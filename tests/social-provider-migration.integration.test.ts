import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { applyMigration } from './helpers/migrations.ts';

test('0015 removes Google-only constraints and preserves existing social data and relationships', async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: 'social-provider-migration-test',
    modules: true, script: 'export default { fetch() { return new Response("test"); } };',
    compatibilityDate: '2026-11-19', d1Databases: ['DB'],
  }] }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  const migrations = (await readdir(new URL('../migrations/', import.meta.url))).filter(name => name.endsWith('.sql')).sort();
  for (const migration of migrations.filter(name => name < '0015_social_provider_neutral.sql')) {
    await applyMigration(db, migration);
  }
  await db.prepare(`INSERT INTO accounts (id, email, display_name, created_at_ms, email_verified_at_ms)
    VALUES ('account', 'social@example.test', 'Social', 10, 10)`).run();
  await db.prepare(`INSERT INTO social_accounts (provider, subject, account_id, email, linked_at_ms)
    VALUES ('google', 'google-subject', 'account', 'social@example.test', 20)`).run();
  await db.prepare(`INSERT INTO oauth_states (state_hash, provider, created_at_ms, expires_at_ms)
    VALUES ('hashed-state', 'google', 30, 40)`).run();

  await applyMigration(db, '0015_social_provider_neutral.sql');

  assert.deepEqual((await db.prepare('SELECT provider, subject, account_id, email, linked_at_ms FROM social_accounts').all()).results,
    [{ provider: 'google', subject: 'google-subject', account_id: 'account', email: 'social@example.test', linked_at_ms: 20 }]);
  assert.deepEqual((await db.prepare('SELECT state_hash, provider, created_at_ms, expires_at_ms FROM oauth_states').all()).results,
    [{ state_hash: 'hashed-state', provider: 'google', created_at_ms: 30, expires_at_ms: 40 }]);
  await db.prepare(`INSERT INTO social_accounts (provider, subject, account_id, email, linked_at_ms)
    VALUES ('apple', 'apple-subject', 'account', 'social@example.test', 50)`).run();
  await db.prepare(`INSERT INTO oauth_states (state_hash, provider, created_at_ms, expires_at_ms)
    VALUES ('another-hash', 'apple', 60, 70)`).run();
  await assert.rejects(() => db.prepare(`INSERT INTO social_accounts
    (provider, subject, account_id, email, linked_at_ms) VALUES ('  ', 'invalid', 'account', 'social@example.test', 80)`).run());
  await assert.rejects(() => db.prepare(`INSERT INTO oauth_states
    (state_hash, provider, created_at_ms, expires_at_ms) VALUES ('blank-provider', '  ', 1, 2)`).run());
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_list(social_accounts)').all()).results.map(row => row.table), ['accounts']);
  await db.prepare("DELETE FROM accounts WHERE id = 'account'").run();
  assert.equal((await db.prepare('SELECT count(*) AS count FROM social_accounts').first<{ count: number }>())?.count, 0);
});
