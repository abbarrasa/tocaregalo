import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Miniflare, Response as MiniflareResponse, convertV4MiniflareOptions } from 'miniflare';
import { applyMigration } from './helpers/migrations.ts';
import { authObject } from '../src/adapters/http/validation/json-object.ts';

test('public contact form sends through Worker without persisting form data and enforces the IP limit', async t => {
  const output = await mkdtemp(join(tmpdir(), 'tocaregalo-contact-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'deploy', '--dry-run', '--outdir', output], {
    env: { ...process.env, XDG_CONFIG_HOME: join(output, 'config'), WRANGLER_SEND_METRICS: 'false' }, stdio: 'pipe',
  });
  const origin = 'https://app.example.test';
  const messages: Record<string, unknown>[] = [];
  const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
    name: 'contact-test', modules: true, script: await readFile(join(output, 'worker.js'), 'utf8'),
    compatibilityDate: '2026-11-19', d1Databases: ['DB'],
    bindings: { APP_ORIGIN: origin, RESEND_API_KEY: 'synthetic-key', RESEND_FROM_EMAIL: 'sender@example.test' },
    outboundService: async request => {
      assert.equal(request.url, 'https://api.resend.com/emails');
      const body = authObject(await request.json()); messages.push(body);
      return new MiniflareResponse(null, { status: 202 });
    },
  }] }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  for (const name of ['0001_draws.sql', '0002_accounts_groups.sql', '0003_sessions.sql', '0004_public_auth.sql']) await applyMigration(db, name);
  const inquiry = { name: 'Ada Lovelace', email: 'ada@example.test', subject: 'Una consulta', message: 'Primera línea\nSegunda línea' };
  const post = (body: unknown, headers: Record<string, string> = {}) => mf.dispatchFetch(origin + '/api/contact', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.42', ...headers },
    body: JSON.stringify(body),
  });

  await t.test('rejects untrusted origins, wrong content type and invalid fields', async () => {
    assert.equal((await post(inquiry, { Origin: 'https://attacker.example.test' })).status, 403);
    assert.equal((await post(inquiry, { 'Content-Type': 'text/plain' })).status, 415);
    const invalid = await post({ ...inquiry, message: '🙂'.repeat(2501) });
    assert.equal(invalid.status, 400);
    const body = authObject(await invalid.json());
    assert.equal(typeof authObject(body.fields).message, 'string');
    assert.equal(messages.length, 0);
  });

  await t.test('delivers to support with Reply-To and returns no submitted values', async () => {
    const response = await post(inquiry);
    assert.equal(response.status, 202);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const responseBody = await response.text();
    assert.deepEqual(JSON.parse(responseBody), { status: 'accepted' });
    assert.equal(responseBody.includes(inquiry.email), false);
    const mail = messages.at(-1); assert.ok(mail);
    assert.deepEqual(mail.to, ['support@tocaregalo.es']);
    assert.equal(mail.subject, inquiry.subject);
    assert.equal(mail.reply_to, inquiry.email);
    assert.match(String(mail.text), /Ada Lovelace/);
    assert.match(String(mail.text), /Primera línea\nSegunda línea/);
  });

  await t.test('limits to five successful submissions per IP per 15-minute window', async () => {
    for (let attempt = 0; attempt < 4; attempt++) assert.equal((await post(inquiry)).status, 202);
    const blocked = await post(inquiry);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get('Retry-After'), '900');
    assert.equal(messages.length, 5);
  });

  await t.test('stores only the hashed rate-limit key, never inquiry fields', async () => {
    const rows = await db.prepare('SELECT key_hash FROM auth_rate_limits').all<{ key_hash: string }>();
    assert.equal(rows.results.length, 1);
    const persisted = JSON.stringify(rows.results);
    for (const value of [...Object.values(inquiry), '203.0.113.42']) assert.equal(persisted.includes(value), false);
  });
});
