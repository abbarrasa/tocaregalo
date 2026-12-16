import assert from 'node:assert/strict';
import test from 'node:test';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

async function exists(path: string): Promise<boolean> {
  try { await access(path); return true; } catch { return false; }
}

async function assertBuildAndDryRunPrecedeD1(commandLog: string): Promise<void> {
  const commands = (await readFile(commandLog, 'utf8')).trim().split('\n');
  const buildIndex = commands.indexOf('npm run build:frontend');
  const dryRunIndex = commands.findIndex(command =>
    command.startsWith('npx wrangler deploy --dry-run '));
  const firstD1Index = commands.findIndex(command => command.startsWith('npx wrangler d1 '));

  assert.notEqual(buildIndex, -1, 'frontend build should run');
  assert.notEqual(dryRunIndex, -1, 'Worker dry run should run');
  assert.notEqual(firstD1Index, -1, 'deployment should reach a D1 operation');
  assert.ok(buildIndex < firstD1Index, 'frontend build must precede D1 operations');
  assert.ok(dryRunIndex < firstD1Index, 'Worker dry run must precede D1 operations');
}

async function runDeploy(t: { after(callback: () => void): void }, options: {
  encryptionKey: string;
  existingEncryptedBackup?: string;
}) {
  const temporary = await mkdtemp(join(tmpdir(), 'tocaregalo-deploy-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const bin = join(temporary, 'bin');
  await mkdir(bin);
  const migrationPlan = join(temporary, 'migration-plan.txt');
  const commandLog = join(temporary, 'npx.log');
  const backupPath = join(temporary, 'private', 'before-migrations.sql');
  const encryptedBackupPath = `${backupPath}.enc`;
  const githubOutput = join(temporary, 'github-output');
  const commit = 'a'.repeat(40);
  const releaseTag = 'v1.2.3';
  await writeFile(migrationPlan, 'Migration plan\n');
  await writeFile(githubOutput, '');
  if (options.existingEncryptedBackup !== undefined) {
    await mkdir(dirname(encryptedBackupPath), { recursive: true });
    await writeFile(encryptedBackupPath, options.existingEncryptedBackup);
  }

  await writeFile(join(bin, 'git'), `#!/usr/bin/env bash
case "$*" in
  'check-ref-format refs/tags/${releaseTag}') exit 0 ;;
  'fetch --quiet origin main --tags') exit 0 ;;
  'rev-parse --verify refs/tags/${releaseTag}^{commit}'| 'rev-parse HEAD') printf '%s\\n' "$DEPLOY_TEST_COMMIT" ;;
  'merge-base --is-ancestor ${commit} origin/main') exit 0 ;;
  'status --porcelain') exit 0 ;;
  *) printf 'Unexpected git call: %s\\n' "$*" >&2; exit 97 ;;
esac
`, { mode: 0o700 });
  await writeFile(join(bin, 'npm'), `#!/usr/bin/env bash
printf 'npm %s\n' "$*" >>"$DEPLOY_TEST_COMMAND_LOG"
if [[ "$1" == --version ]]; then printf '10.0.0\\n'; exit 0; fi
[[ "$1" == ci ]] && exit 0
[[ "$1" == run && "$2" == build:frontend ]] && exit 0
exit 97
`, { mode: 0o700 });
  await writeFile(join(bin, 'npx'), `#!/usr/bin/env bash
printf 'npx %s\\n' "$*" >>"$DEPLOY_TEST_COMMAND_LOG"
if [[ "$*" == 'wrangler d1 migrations list '* ]]; then cat "$DEPLOY_TEST_MIGRATION_PLAN"; exit 0; fi
if [[ "$*" == 'wrangler d1 export '* ]]; then
  previous=''; output=''
  for argument in "$@"; do
    if [[ "$previous" == --output ]]; then output="$argument"; fi
    previous="$argument"
  done
  printf 'sensitive plaintext SQL\\n' >"$output"
  exit 0
fi
exit 0
`, { mode: 0o700 });

  const result = spawnSync('bash', [join(projectRoot, 'scripts/deploy-production.sh'),
    '--mode', 'deploy', '--tag', releaseTag, '--commit', commit,
    '--migration-plan-file', migrationPlan], {
    cwd: projectRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: [bin, dirname(process.execPath), process.env.PATH ?? ''].join(delimiter),
      DEPLOY_TEST_COMMIT: commit,
      DEPLOY_TEST_COMMAND_LOG: commandLog,
      DEPLOY_TEST_MIGRATION_PLAN: migrationPlan,
      D1_BACKUP_ENCRYPTION_KEY: options.encryptionKey,
      TOCAREGALO_BACKUP_FILE: backupPath,
      GITHUB_OUTPUT: githubOutput,
    },
  });

  return { result, backupPath, encryptedBackupPath, commandLog, githubOutput };
}

test('CI deploy refuses a missing backup key before D1 export or backup-path creation', async t => {
  const { result, backupPath, commandLog, githubOutput } = await runDeploy(t, { encryptionKey: '' });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /D1_BACKUP_ENCRYPTION_KEY is required for CI deployments/);
  const commands = await readFile(commandLog, 'utf8').catch(() => '');
  assert.doesNotMatch(commands, /d1 export/);
  assert.equal(await exists(backupPath), false);
  assert.equal(await exists(dirname(backupPath)), false);
  assert.equal(await readFile(githubOutput, 'utf8'), '');
});

test('CI deploy removes plaintext export when encryption rejects a malformed key', async t => {
  const { result, backupPath, encryptedBackupPath, commandLog } = await runDeploy(t, {
    encryptionKey: 'not-a-32-byte-key',
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /must decode to exactly 32 bytes/);
  assert.match(await readFile(commandLog, 'utf8'), /npx wrangler d1 export/);
  await assertBuildAndDryRunPrecedeD1(commandLog);
  assert.equal(await exists(backupPath), false);
  assert.equal(await exists(encryptedBackupPath), false);
});

test('CI deploy removes plaintext export but preserves an existing encrypted backup', async t => {
  const existingEncryptedBackup = 'previous encrypted backup';
  const { result, backupPath, encryptedBackupPath, commandLog } = await runDeploy(t, {
    encryptionKey: Buffer.alloc(32, 7).toString('base64'),
    existingEncryptedBackup,
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /EEXIST/);
  await assertBuildAndDryRunPrecedeD1(commandLog);
  assert.equal(await exists(backupPath), false);
  assert.equal(await readFile(encryptedBackupPath, 'utf8'), existingEncryptedBackup);
});
