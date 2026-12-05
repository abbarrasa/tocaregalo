import { WebCryptoSessionTokenSecurity } from '../src/adapters/infrastructure/crypto/web-crypto-session-token-security.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthenticationService } from '../src/application/authentication-service.ts';
import { SessionService } from '../src/application/session-service.ts';
import type { SessionStore } from '../src/application/ports/outgoing/session-store.ts';
import type { CredentialStore } from '../src/application/ports/outgoing/credential-store.ts';
import type { PasswordHasher } from '../src/application/ports/outgoing/password-hasher.ts';
import type { IdGenerator } from '../src/application/ports/outgoing/id-generator.ts';
import type { Clock } from '../src/application/ports/outgoing/clock.ts';
import { registrationInput } from '../src/domain/authentication.ts';

test('registration uses injected identity and time and passes the normalized account with its password hash', async () => {
  let created: unknown;
  let savedHash = '';
  const credentials: CredentialStore = {
    async create(account, passwordHash) { created = account; savedHash = passwordHash; },
    async findCredential() { return null; },
  };
  const passwords: PasswordHasher = {
    async hash(password) { assert.equal(password, 'secret1'); return 'encoded-password'; },
    async verify() { return false; },
  };
  const sessionStore: SessionStore = {
    async insert() {}, async insertForCredential() { return false; },
    async findActive() { return null; }, async remove() {},
  };
  const service = new AuthenticationService(
    credentials,
    passwords,
    new SessionService(sessionStore, { now: () => 1_000 }, new WebCryptoSessionTokenSecurity()),
    { generate: () => '00000000-0000-4000-8000-000000000001' } satisfies IdGenerator,
    { now: () => 1_234 } satisfies Clock,
  );

  const account = await service.register(registrationInput({
    email: ' Alice@EXAMPLE.TEST ', name: ' Alice ', password: 'secret1',
  }));

  assert.deepEqual(account, {
    id: '00000000-0000-4000-8000-000000000001', email: 'alice@example.test', displayName: 'Alice',
    lastName: null, phone: null, createdAtMs: 1_234,
  });
  assert.deepEqual(created, account);
  assert.equal(savedHash, 'encoded-password');
});
