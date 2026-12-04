import assert from 'node:assert/strict';
import test from 'node:test';
import { applicationOrigin, hasTrustedOrigin } from '../src/adapters/http/security/application-origin.ts';
import { hasValidSessionCsrf } from '../src/adapters/http/security/session-csrf.ts';
import { sessionCsrfToken } from '../src/domain/session.ts';

test('application origin accepts only an exact HTTPS origin without path or trailing slash', () => {
  assert.equal(applicationOrigin('https://app.example.test'), 'https://app.example.test');
  for (const value of ['http://app.example.test', 'https://app.example.test/', 'https://app.example.test/path', 'not a URL']) {
    assert.equal(applicationOrigin(value), null, value);
  }
});

test('trusted origin requires exact equality with the validated configured origin', () => {
  const request = new Request('https://api.example.test/api/action', { headers: { Origin: 'https://app.example.test' } });
  assert.equal(hasTrustedOrigin(request, 'https://app.example.test'), true);
  assert.equal(hasTrustedOrigin(request, 'https://app.example.test/'), false);
  assert.equal(hasTrustedOrigin(new Request(request.url), 'https://app.example.test'), false);
});

test('session CSRF check accepts only the token bound to the session credential', async () => {
  const token = 'a'.repeat(64);
  const csrf = await sessionCsrfToken(token);
  assert.equal(await hasValidSessionCsrf(new Request('https://app.example.test/api/action', {
    headers: { 'X-CSRF-Token': csrf },
  }), token), true);
  assert.equal(await hasValidSessionCsrf(new Request('https://app.example.test/api/action', {
    headers: { 'X-CSRF-Token': 'incorrect' },
  }), token), false);
  assert.equal(await hasValidSessionCsrf(new Request('https://app.example.test/api/action'), token), false);
});
