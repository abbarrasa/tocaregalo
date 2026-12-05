import assert from 'node:assert/strict';
import test from 'node:test';
import { createPasswordRecoveryToken, hashPasswordRecoveryToken } from '../src/adapters/infrastructure/crypto/web-crypto-recovery-token-security.ts';
import { WebCryptoRecoveryTokenSecurity } from '../src/adapters/infrastructure/crypto/web-crypto-recovery-token-security.ts';
import { hashEmailVerificationToken } from '../src/adapters/infrastructure/crypto/web-crypto-verification-token-security.ts';
import { WebCryptoSessionTokenSecurity } from '../src/adapters/infrastructure/crypto/web-crypto-session-token-security.ts';
import { PasswordRecoveryService, type PasswordRecoveryStore } from '../src/application/password-recovery-service.ts';
import { AuthInputError, normalizeLoginIdentifier } from '../src/domain/authentication.ts';
import { RecoveryEmailSender } from '../src/adapters/infrastructure/mail/recovery-email-sender.ts';
import { MailDeliveryError } from '../src/application/mail-delivery.ts';
import { ResendTransport } from '../src/adapters/infrastructure/mail/resend-transport.ts';

test('recovery tokens are random and cannot cross session or email-verification purposes', async () => {
  const token = createPasswordRecoveryToken();
  assert.notEqual(token, createPasswordRecoveryToken());
  const hash = await hashPasswordRecoveryToken(token);
  assert.notEqual(hash, token);
  assert.equal(await hashPasswordRecoveryToken('a'.repeat(64)), 'b47a42dc5c34f3505f02776f6ec9f8ba05960b810bbeedbe10b4b9104f15de8c');
  assert.notEqual(hash, await hashEmailVerificationToken(token));
  assert.notEqual(hash, await new WebCryptoSessionTokenSecurity().hash(token));
  await assert.rejects(hashPasswordRecoveryToken('invalid'), RangeError);
});

test('recovery normalizes national phones with the configured local prefix', () => {
  assert.equal(normalizeLoginIdentifier('2025550100', '+1'), '+12025550100');
  assert.equal(normalizeLoginIdentifier('+34 612345678', '+1'), '+34612345678');
  assert.equal(normalizeLoginIdentifier('34 612345678', '+34'), '+34612345678');
  assert.equal(normalizeLoginIdentifier('34991234567', '+55'), '+5534991234567');
  assert.throws(() => normalizeLoginIdentifier('phone123', '+1'), AuthInputError);
});

test('recovery rechecks expiry after hashing and cleans up only the failed delivery token', async () => {
  let now = 0;
  let issuedHash = '';
  let invalidated = '';
  let consumedAt = -1;
  let consumptionId = '';
  const store: PasswordRecoveryStore = {
    async issue(_identifier, hash, created, expires) {
      issuedHash = hash; assert.equal(created, 0); assert.equal(expires, 1800000);
      return { email: 'stored@example.test' };
    },
    async invalidate(hash) { invalidated = hash; },
    async isActive() { return true; },
    async consume(_hash, passwordHash, time, id) { assert.equal(passwordHash, 'new-hash'); consumedAt = time; consumptionId = id; return false; },
  };
  const service = new PasswordRecoveryService(store, {
    async hash(password) { assert.equal(password, '      '); now = 1800000; return 'new-hash'; },
    async verify() { assert.fail('Recovery does not verify an old password'); },
  }, { async send(message) { assert.equal(message.email, 'stored@example.test'); throw new MailDeliveryError(); } },
  new WebCryptoRecoveryTokenSecurity(), { now: () => now }, { generate: () => 'application-consumption-id' });
  await assert.rejects(service.request('lookup@example.test', 1800000), MailDeliveryError);
  assert.equal(invalidated, issuedHash);
  assert.equal(await service.confirm(createPasswordRecoveryToken(), '      '), false);
  assert.equal(consumedAt, 1800000);
  assert.equal(consumptionId, 'application-consumption-id');
  await assert.rejects(service.confirm(createPasswordRecoveryToken(), '12345'), AuthInputError);
});

test('recovery sender uses distinct content and never follows redirects or leaks provider errors', async () => {
  const message = { email: 'stored@example.test', token: createPasswordRecoveryToken(), expiresAtMs: 1800000 };
  const sender = new RecoveryEmailSender(new ResendTransport({ apiKey: 'synthetic-key', fromEmail: 'sender@example.test' }, async (_url, init) => {
    assert.equal(init?.redirect, 'manual');
    assert.ok(typeof init?.body === 'string');
    assert.ok(init.body.includes('Recupera tu contraseña'));
    assert.ok(init.body.includes(message.token));
    assert.equal(init.body.includes('Confirma tu correo'), false);
    return new Response(null, { status: 202 });
  }));
  await sender.send(message);
  const failed = new RecoveryEmailSender(new ResendTransport({ apiKey: 'synthetic-key', fromEmail: 'sender@example.test' },
    async () => new Response('sensitive', { status: 302 })));
  await assert.rejects(failed.send(message), error => error instanceof MailDeliveryError && !error.message.includes('sensitive'));
});
