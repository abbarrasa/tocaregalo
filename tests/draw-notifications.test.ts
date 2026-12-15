import assert from 'node:assert/strict';
import test from 'node:test';
import { DrawNotificationService, type DrawNotificationStore } from '../src/application/draw-notification-service.ts';
import { DrawNotificationEmailSender } from '../src/adapters/infrastructure/mail/draw-notification-email-sender.ts';
import { authObject } from '../src/adapters/http/validation/json-object.ts';
import { ResendTransport } from '../src/adapters/infrastructure/mail/resend-transport.ts';
import type { IdGenerator } from '../src/application/ports/outgoing/id-generator.ts';

test('draw-ready email contains an absolute event link and keeps assignment details private', async () => {
  const sender = new DrawNotificationEmailSender(new ResendTransport({ apiKey: 'synthetic-key', fromEmail: 'sender@example.test' }, async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails'); assert.equal(options?.redirect, 'manual');
    const body = authObject(JSON.parse(String(options?.body)));
    assert.deepEqual(body.to, ['participant@example.test']);
    assert.equal(body.subject, 'Ya puedes ver a quién te toca regalar · TocaRegalo');
    assert.ok(typeof body.text === 'string'); const text = body.text;
    assert.ok(typeof text === 'string'); assert.match(text, /El sorteo está listo/);
    assert.match(text, /Ver a quién me toca: https:\/\/localhost:5173\/app\/#events\/evento-1/);
    assert.ok(typeof body.html === 'string' && body.html.includes('¡El sorteo está listo!'));
    assert.ok(body.html.includes('href="https://localhost:5173/app/#events/evento-1"'));
    return new Response(null, { status: 202 });
  }), 'https://localhost:5173/app');
  await sender.send({ eventId: 'evento-1', email: 'participant@example.test' });
});

test('failed sends use the existing six-failure policy and do not stop later notifications', async () => {
  const failures: Array<{ count: number; next: number | null }> = []; let accepted = 0;
  const leaseTokens: string[] = [];
  let tokenNumber = 0;
  const ids: IdGenerator = { generate() { return `lease-token-${++tokenNumber}`; } };
  const store: DrawNotificationStore = {
    async due() { return [{ eventId: 'bad', accountId: 'a' }, { eventId: 'last', accountId: 'b' }, { eventId: 'good', accountId: 'c' }]; },
    async claim(id, token, now, expires) { leaseTokens.push(token); assert.equal(now, 1000); assert.equal(expires, 121000); return { ...id, token, failedAttempts: id.eventId === 'last' ? 5 : 0 }; },
    async message(lease) { return { eventId: lease.eventId, email: 'participant@example.test' }; },
    async fail(_lease, count, next) { failures.push({ count, next }); },
    async accept() { accepted++; },
  };
  const result = await new DrawNotificationService(store, { async send(message) { if (message.eventId !== 'good') throw new Error('Private failure'); } }, ids, { now: () => 1000 }).run();
  assert.deepEqual(result, { accepted: 1, failed: 2, skipped: 0 }); assert.equal(accepted, 1);
  assert.deepEqual(leaseTokens, ['lease-token-1', 'lease-token-2', 'lease-token-3']);
  assert.equal(new Set(leaseTokens).size, leaseTokens.length);
  assert.deepEqual(failures, [{ count: 1, next: 61000 }, { count: 6, next: null }]);
});

test('lease and membership rechecks skip unavailable notifications without attempting delivery', async () => {
  const store: DrawNotificationStore = {
    async due() { return [{ eventId: 'claimed-elsewhere', accountId: 'a' }, { eventId: 'removed', accountId: 'b' }]; },
    async claim(id, token) { return id.accountId === 'a' ? null : { ...id, token, failedAttempts: 0 }; },
    async message() { return null; }, async accept() { assert.fail(); }, async fail() { assert.fail(); },
  };
  assert.deepEqual(await new DrawNotificationService(store, { async send() { assert.fail(); } }, { generate: () => 'lease' }, { now: () => 0 }).run(), { accepted: 0, failed: 0, skipped: 2 });
});

test('a provider acceptance followed by persistence failure is not reclassified as a failed send', async () => {
  const store: DrawNotificationStore = {
    async due() { return [{ eventId: 'event', accountId: 'a' }]; },
    async claim(id, token) { return { ...id, token, failedAttempts: 0 }; },
    async message() { return { eventId: 'event', email: 'a@example.test' }; },
    async accept() { throw new Error('Acknowledgement unavailable'); }, async fail() { assert.fail('Do not count an accepted send as failed'); },
  };
  await assert.rejects(new DrawNotificationService(store, { async send() {} }, { generate: () => 'lease' }, { now: () => 0 }).run(), /Acknowledgement unavailable/);
});
