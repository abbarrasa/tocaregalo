import assert from 'node:assert/strict';
import test from 'node:test';
import { handleAuthRequest } from '../src/adapters/http/auth-routes.ts';
import { handleEmailVerificationRequest } from '../src/adapters/http/email-verification-routes.ts';
import { handlePasswordRecoveryRequest } from '../src/adapters/http/password-recovery-routes.ts';

const origin = 'https://localhost:5173';
const token = 'a'.repeat(64);
const csrf = 'b'.repeat(64);

test('login cookie lifetime uses the injected clock when calculating remaining session time', async () => {
  const response = await handleAuthRequest(new Request(origin + '/api/login', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'person@example.test', password: 'secret1' }),
  }), {
    authentication: {
      async register() { assert.fail('Registration is not used'); },
      async login(_identifier, _password, lifetimeMs) {
        assert.equal(lifetimeMs, 60_000);
        return { token, csrfToken: csrf, expiresAtMs: 5_001 };
      },
    },
    limiter: { async allow() { return true; } },
    applicationOrigin: origin,
    sessionTtlSeconds: '60',
    clock: { now: () => 1_001 },
  });

  assert.equal(response.status, 200);
  assert.match(response.headers.get('Set-Cookie') ?? '', /Max-Age=4(?:;|$)/);
});

test('login rejects a session TTL that overflows the injected current time before authentication', async () => {
  let loginCalls = 0;
  const response = await handleAuthRequest(new Request(origin + '/api/login', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'person@example.test', password: 'secret1' }),
  }), {
    authentication: {
      async register() { assert.fail('Registration is not used'); },
      async login() { loginCalls++; return null; },
    },
    limiter: { async allow() { return true; } },
    applicationOrigin: origin,
    sessionTtlSeconds: '1',
    clock: { now: () => Number.MAX_SAFE_INTEGER - 999 },
  });

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'Authentication unavailable' });
  assert.equal(loginCalls, 0);
});

test('email verification rejects a TTL that overflows the injected current time', async () => {
  let issueCalls = 0;
  const response = await handleEmailVerificationRequest(new Request(origin + '/api/email-verification/request', {
    method: 'POST', headers: {
      Origin: origin,
      Cookie: '__Host-tocaregalo_session=' + token,
      'X-CSRF-Token': csrf,
      'Content-Type': 'application/json',
    }, body: '{}',
  }), {
    sessions: {
      async authenticate() { return { tokenHash: 'hash', accountId: 'account', createdAtMs: 0, expiresAtMs: Number.MAX_SAFE_INTEGER }; },
      async revoke() {}, async csrfToken() { return csrf; },
    },
    verification: { async request() { issueCalls++; return true; }, async confirm() { return false; } },
    limiter: { async allow() { return true; } },
    applicationOrigin: origin,
    tokenTtlSeconds: '1',
    clock: { now: () => Number.MAX_SAFE_INTEGER - 999 },
  });

  assert.equal(response.status, 503);
  assert.equal(issueCalls, 0);
});

test('password recovery rejects a TTL that overflows the injected current time', async () => {
  let scheduled = 0;
  const response = await handlePasswordRecoveryRequest(new Request(origin + '/api/password-recovery/request', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'person@example.test' }),
  }), {
    recovery: { async request() {}, async confirm() { return false; } },
    limiter: { async allow() { return true; } },
    applicationOrigin: origin,
    tokenTtlSeconds: '1',
    schedule() { scheduled++; },
    clock: { now: () => Number.MAX_SAFE_INTEGER - 999 },
  });

  assert.equal(response.status, 503);
  assert.equal(scheduled, 0);
});
