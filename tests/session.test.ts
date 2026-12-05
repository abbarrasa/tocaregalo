import assert from 'node:assert/strict';
import test from 'node:test';
import { isSessionToken, equalCsrfTokens } from '../src/domain/session.ts';
import { WebCryptoSessionTokenSecurity } from '../src/adapters/infrastructure/crypto/web-crypto-session-token-security.ts';
import { sessionCookie, sessionCookieName, readSessionCookie, expiredSessionCookie } from '../src/adapters/http/session-cookie.ts';

test('session tokens are random and their stored hashes cannot be used as CSRF tokens', async () => {
  const security = new WebCryptoSessionTokenSecurity();
  const token = security.create();
  const anotherToken = security.create();
  const hash = await security.hash(token);
  const csrf = await security.csrfToken(token);
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.notEqual(token, anotherToken);
  assert.notEqual(hash, token);
  assert.notEqual(csrf, hash);
  assert.notEqual(csrf, token);
  assert.equal(hash, await security.hash(token));
  assert.ok(equalCsrfTokens(csrf, await security.csrfToken(token)));
  assert.equal(equalCsrfTokens(hash, csrf), false);
  assert.equal(equalCsrfTokens('', csrf), false);
  await assert.rejects(security.hash('invalid'), RangeError);

  const fixedToken = 'a'.repeat(64);
  assert.equal(await security.hash(fixedToken), 'ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb');
  assert.equal(await security.csrfToken(fixedToken), 'cbcdadeed2f6dafd5f8c2d96b6a79e44a00f73b3ec777b56167bf1c897efccbc');
});

test('cookies reject ambiguity and preserve secure attributes on issue and deletion', () => {
  const token = new WebCryptoSessionTokenSecurity().create();
  const cookie = sessionCookie(token, 60);
  for (const attribute of ['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=60']) {
    assert.ok(cookie.includes(attribute));
  }
  assert.equal(cookie.includes('Domain='), false);
  assert.equal(readSessionCookie(`unrelated=x; ${sessionCookieName}=${token}`), token);
  assert.equal(readSessionCookie(`${sessionCookieName}=${token}; ${sessionCookieName}=${token}`), null);
  assert.equal(readSessionCookie(`${sessionCookieName}=invalid`), null);
  assert.equal(readSessionCookie(null), null);
  assert.ok(expiredSessionCookie().includes('Max-Age=0'));
  assert.ok(expiredSessionCookie().includes('Secure; HttpOnly; SameSite=Lax'));
  assert.throws(() => sessionCookie(token, 0), RangeError);
  assert.throws(() => sessionCookie('invalid', 60), RangeError);
});
