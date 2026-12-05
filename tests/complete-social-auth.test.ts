import { WebCryptoSessionTokenSecurity } from '../src/adapters/infrastructure/crypto/web-crypto-session-token-security.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { CompleteSocialAuthService } from '../src/application/complete-social-auth-service.ts';
import { SocialAuthService } from '../src/application/social-auth-service.ts';
import { SessionService } from '../src/application/session-service.ts';
import { SocialProviderError } from '../src/application/errors/social-auth-errors.ts';

function fixture(options: { active?: boolean; consumed?: string | null; providerError?: Error } = {}) {
  let now = 100;
  let insertedSession: { accountId: string; createdAtMs: number; expiresAtMs: number } | undefined;
  const calls: string[] = [];
  const states = {
    async insert() {},
    async find(_hash: string, _provider: string, checkedAt: number) {
      assert.equal(_provider, 'synthetic-provider');
      calls.push('find'); assert.equal(checkedAt, 100); return options.active ?? true;
    },
    async consume(_hash: string, _provider: string, checkedAt: number) {
      assert.equal(_provider, 'synthetic-provider');
      calls.push('consume'); assert.equal(checkedAt, 150); now = 200; return options.consumed === undefined ? 'consumed' : options.consumed;
    },
  };
  const provider = {
    id: 'synthetic-provider',
    configured() { return true; }, async authorizationUrl() { return 'unused'; },
    async exchange(code: string) {
      calls.push('exchange'); assert.equal(code, 'authorization-code'); now = 150;
      if (options.providerError) throw options.providerError;
      return { subject: 'subject-1', email: 'person@example.test', displayName: 'Person', emailVerified: true as const };
    },
  };
  const socialAuth = new SocialAuthService({
    async resolve(input) {
      assert.equal(input.provider, 'synthetic-provider');
      calls.push('resolve'); assert.equal(input.linkedAtMs, 200);
      assert.equal(input.newAccountId, 'generated-account-id');
      return { id: 'account-1', email: input.email, displayName: input.displayName, lastName: null, phone: null, createdAtMs: 1, emailVerifiedAtMs: 1 };
    },
  }, new SessionService({
    async insert(session) { calls.push('session'); insertedSession = session; now = 250; },
    async insertForCredential() { return false; }, async findActive() { return null; }, async remove() {},
  }, { now: () => now }, new WebCryptoSessionTokenSecurity()), { now: () => now },
    { generate: () => 'generated-account-id' });
  const service = new CompleteSocialAuthService(states, provider, {
    create: () => 'unused', async hash(state) { calls.push('hash'); assert.equal(state, 'state-1'); return 'state-hash'; },
  }, socialAuth, { now: () => now });
  return { service, calls, get insertedSession() { return insertedSession; } };
}

test('OAuth callback checks, exchanges, consumes and issues a session in the established order', async () => {
  const subject = fixture();
  const result = await subject.service.execute({ state: 'state-1', browserBinding: 'state-hash', code: 'authorization-code', sessionTtlSeconds: '1' });
  assert.equal(result.kind, 'authenticated');
  if (result.kind !== 'authenticated') assert.fail('Expected a session to be issued');
  assert.ok(result.token.length > 0);
  assert.equal(result.remainingMs, 950);
  assert.deepEqual(subject.calls, ['hash', 'find', 'exchange', 'consume', 'resolve', 'session']);
  assert.equal(subject.insertedSession?.accountId, 'account-1');
  assert.equal(subject.insertedSession?.createdAtMs, 200);
  assert.equal(subject.insertedSession?.expiresAtMs, 1200);
});

test('OAuth callback rejects mismatched or expired state before exchanging the provider code', async () => {
  const mismatch = fixture();
  assert.deepEqual(await mismatch.service.execute({ state: 'state-1', browserBinding: 'other-hash', code: 'authorization-code', sessionTtlSeconds: '1' }), { kind: 'invalid' });
  assert.deepEqual(mismatch.calls, ['hash']);

  const expired = fixture({ active: false });
  assert.deepEqual(await expired.service.execute({ state: 'state-1', browserBinding: 'state-hash', code: 'authorization-code', sessionTtlSeconds: '1' }), { kind: 'invalid' });
  assert.deepEqual(expired.calls, ['hash', 'find']);
});

test('OAuth callback consumes state after provider exchange and rejects a lost race without issuing a session', async () => {
  const subject = fixture({ consumed: null });
  assert.deepEqual(await subject.service.execute({ state: 'state-1', browserBinding: 'state-hash', code: 'authorization-code', sessionTtlSeconds: '1' }), { kind: 'invalid' });
  assert.deepEqual(subject.calls, ['hash', 'find', 'exchange', 'consume']);
  assert.equal(subject.insertedSession, undefined);
});

test('OAuth callback consumes state before rejecting invalid session TTL and classifies provider errors', async () => {
  const invalidTtl = fixture();
  assert.deepEqual(await invalidTtl.service.execute({ state: 'state-1', browserBinding: 'state-hash', code: 'authorization-code', sessionTtlSeconds: '0' }), { kind: 'unavailable' });
  assert.deepEqual(invalidTtl.calls, ['hash', 'find', 'exchange', 'consume']);

  const unexpectedProviderFailure = new Error('provider failed');
  const rejectedProvider = fixture({ providerError: unexpectedProviderFailure });
  assert.deepEqual(await rejectedProvider.service.execute({ state: 'state-1', browserBinding: 'state-hash', code: 'authorization-code', sessionTtlSeconds: '1' }),
    { kind: 'unavailable' });
  assert.deepEqual(rejectedProvider.calls, ['hash', 'find', 'exchange']);

  const knownProviderError = fixture({ providerError: new SocialProviderError('invalid') });
  assert.deepEqual(await knownProviderError.service.execute({ state: 'state-1', browserBinding: 'state-hash', code: 'authorization-code', sessionTtlSeconds: '1' }),
    { kind: 'provider-error', reason: 'invalid' });
});

test('OAuth callback returns unavailable when the session expiry exceeds the safe timestamp range', async () => {
  let loginCalls = 0;
  const states = {
    async insert() {},
    async find() { return true; },
    async consume() { return 'consumed'; },
  };
  const provider = {
    id: 'synthetic-provider',
    configured() { return true; },
    async authorizationUrl() { return 'unused'; },
    async exchange() {
      return { subject: 'subject-1', email: 'person@example.test', displayName: 'Person', emailVerified: true as const };
    },
  };
  const service = new CompleteSocialAuthService(states, provider, {
    create() { return 'state-1'; },
    async hash() { return 'state-hash'; },
  }, {
    async login() {
      loginCalls++;
      return { token: 'token', csrfToken: 'csrf', expiresAtMs: 1 };
    },
  }, { now: () => Number.MAX_SAFE_INTEGER - 999 });

  const result = await service.execute({
    state: 'state-1', browserBinding: 'state-hash', code: 'authorization-code', sessionTtlSeconds: '1',
  });

  assert.deepEqual(result, { kind: 'unavailable' });
  assert.equal(loginCalls, 0);
});
