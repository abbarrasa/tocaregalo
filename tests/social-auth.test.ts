import { WebCryptoSessionTokenSecurity } from '../src/adapters/infrastructure/crypto/web-crypto-session-token-security.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { SocialAccountsRepository } from '../src/adapters/persistence/d1/social-accounts-repository.ts';
import { SocialAccountAdoptionError } from '../src/application/social-auth-service.ts';
import { GoogleSocialAuth } from '../src/adapters/infrastructure/social-auth/google-social-auth.ts';
import { SocialProviderError } from '../src/application/errors/social-auth-errors.ts';
import type { PersistenceDatabase } from '../src/adapters/persistence/d1/d1.ts';
import { handleSocialAuthRequest, oauthStateCookieName, expiredOAuthStateCookie } from '../src/adapters/http/social-auth-routes.ts';
import { OAuthStatesRepository } from '../src/adapters/persistence/d1/oauth-states-repository.ts';
import { SocialAuthService } from '../src/application/social-auth-service.ts';
import { SessionService } from '../src/application/session-service.ts';
import { SystemClock } from '../src/adapters/infrastructure/runtime/system-clock.ts';
import { StartSocialAuthService } from '../src/application/start-social-auth-service.ts';
import { CompleteSocialAuthService } from '../src/application/complete-social-auth-service.ts';
import { WebCryptoOAuthStateSecurity } from '../src/adapters/infrastructure/crypto/web-crypto-oauth-state-security.ts';
import { DatabaseSync } from 'node:sqlite';
import type { D1Statement, D1Value } from '../src/adapters/persistence/d1/d1.ts';

class SocialD1Statement implements D1Statement {
  private values: D1Value[] = [];
  private readonly db: DatabaseSync;
  readonly sql: string;
  constructor(db: DatabaseSync, sql: string) {
    this.db = db;
    this.sql = sql;
  }
  bind(...values: D1Value[]) { this.values = values; return this; }
  private parameters(): (string | number | null | Uint8Array)[] {
    return this.values.map(value => value instanceof ArrayBuffer ? new Uint8Array(value) : value);
  }
  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...this.parameters()) as T | undefined) ?? null;
  }
  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...this.parameters()) as T[] };
  }
  execute(): void { this.db.prepare(this.sql).run(...this.parameters()); }
}

function socialDatabaseFixture(db: DatabaseSync, beforeLinkedLookup?: () => void): PersistenceDatabase {
  return {
    prepare(sql: string) {
      if (sql.includes('FROM accounts a WHERE a.email = ?')) {
        const statement = new SocialD1Statement(db, sql);
        const originalFirst = statement.first.bind(statement);
        statement.first = async <T>() => {
          const row = await originalFirst<T>();
          beforeLinkedLookup?.();
          return row;
        };
        return statement;
      }
      return new SocialD1Statement(db, sql);
    },
    async batch(statements) {
      db.exec('BEGIN');
      const results: Array<{ success: boolean; results: unknown[] }> = [];
      try {
        for (const statement of statements as SocialD1Statement[]) {
          if (/RETURNING\b/i.test(statement.sql)) {
            const row = await statement.first<Record<string, unknown>>();
            results.push({ success: true, results: row ? [row] : [] });
          } else {
            statement.execute();
            results.push({ success: true, results: [] });
          }
        }
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

test('Google social auth binds fetch and rejects a rejected provider exchange generically', async () => {
  const google = new GoogleSocialAuth({
    GOOGLE_CLIENT_ID: 'client-id',
    GOOGLE_CLIENT_SECRET: 'client-secret',
    GOOGLE_REDIRECT_URI: 'https://localhost:5173/api/auth/google/callback',
  }, { now: () => 1_000 }, (async () => Response.json({ error: 'invalid_grant' }, { status: 400 })) as typeof fetch);
  await assert.rejects(
    google.exchange('expired-code'),
    (error: unknown) => error instanceof SocialProviderError && error.reason === 'invalid',
  );
});

test('Google rejects an expired ID token against its injected clock before fetching JWKS', async () => {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const idToken = `${encode({ alg: 'RS256', kid: 'key-1' })}.${encode({
    iss: 'https://accounts.google.com', aud: 'client-id', exp: 5,
    sub: 'subject', email: 'person@example.test', email_verified: true, name: 'Person',
  })}.AA`;
  let fetchCalls = 0;
  const google = new GoogleSocialAuth({
    GOOGLE_CLIENT_ID: 'client-id',
    GOOGLE_CLIENT_SECRET: 'client-secret',
    GOOGLE_REDIRECT_URI: 'https://localhost:5173/api/auth/google/callback',
  }, { now: () => 5_000 }, (async () => {
    fetchCalls++;
    return Response.json({ id_token: idToken });
  }) as typeof fetch);

  await assert.rejects(google.exchange('authorization-code'),
    (error: unknown) => error instanceof SocialProviderError && error.reason === 'invalid');
  assert.equal(fetchCalls, 1);
});

test('social identity resolution links a verified existing account successfully', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE accounts (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
    last_name TEXT, phone TEXT, created_at_ms INTEGER NOT NULL,
    email_verified_at_ms INTEGER
  ); CREATE TABLE social_accounts (
    provider TEXT NOT NULL, subject TEXT NOT NULL, account_id TEXT NOT NULL,
    email TEXT NOT NULL, linked_at_ms INTEGER NOT NULL,
    PRIMARY KEY(provider, subject), UNIQUE(provider, account_id)
  );`);
  db.prepare(`INSERT INTO accounts VALUES (?, ?, ?, NULL, NULL, ?, ?)`)
    .run('existing', 'ines@example.test', 'Inés', 100, 100);
  const database = socialDatabaseFixture(db);
  const repository = new SocialAccountsRepository(database);
  const result = await repository.resolve({
    provider: 'google', subject: 'google-123', email: 'ines@example.test',
    displayName: 'Inés', linkedAtMs: 200, newAccountId: 'new-social-account',
  });
  assert.equal(result.id, 'existing');
  assert.equal(db.prepare('SELECT count(*) AS count FROM social_accounts').get()?.count, 1);
  db.close();
});

test('existing social identity returns the account email verification timestamp', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE accounts (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
    last_name TEXT, phone TEXT, created_at_ms INTEGER NOT NULL,
    email_verified_at_ms INTEGER
  ); CREATE TABLE social_accounts (
    provider TEXT NOT NULL, subject TEXT NOT NULL, account_id TEXT NOT NULL,
    email TEXT NOT NULL, linked_at_ms INTEGER NOT NULL,
    PRIMARY KEY(provider, subject), UNIQUE(provider, account_id)
  );`);
  db.prepare(`INSERT INTO accounts VALUES (?, ?, ?, NULL, NULL, ?, ?)`).run(
    'existing', 'linked@example.test', 'Linked', 100, 150,
  );
  db.prepare(`INSERT INTO social_accounts VALUES (?, ?, ?, ?, ?)`).run(
    'google', 'google-existing', 'existing', 'linked@example.test', 150,
  );
  const repository = new SocialAccountsRepository(socialDatabaseFixture(db));

  const account = await repository.resolve({
    provider: 'google', subject: 'google-existing', email: 'linked@example.test',
    displayName: 'Linked', linkedAtMs: 200, newAccountId: 'unused-account-id',
  });

  assert.equal(account.emailVerifiedAtMs, 150);
  db.close();
});

test('social account creation persists the ID supplied by the application', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE accounts (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
    last_name TEXT, phone TEXT, created_at_ms INTEGER NOT NULL,
    email_verified_at_ms INTEGER
  ); CREATE TABLE social_accounts (
    provider TEXT NOT NULL, subject TEXT NOT NULL, account_id TEXT NOT NULL,
    email TEXT NOT NULL, linked_at_ms INTEGER NOT NULL,
    PRIMARY KEY(provider, subject), UNIQUE(provider, account_id)
  );`);
  const repository = new SocialAccountsRepository(socialDatabaseFixture(db));
  const account = await repository.resolve({
    provider: 'google', subject: 'google-new', email: 'new@example.test', displayName: 'New',
    linkedAtMs: 200, newAccountId: 'application-generated-id',
  });
  assert.equal(account.id, 'application-generated-id');
  assert.equal(db.prepare('SELECT id FROM accounts WHERE email=?').get('new@example.test')?.id, 'application-generated-id');
  db.close();
});

test('social authentication timestamps identity linking with its injected clock', async () => {
  let linkedAtMs = -1;
  const account = {
    id: 'existing', email: 'ines@example.test', displayName: 'Inés', lastName: null, phone: null,
    createdAtMs: 100, emailVerifiedAtMs: 100,
  };
  const socialAuth = new SocialAuthService({
    async resolve(input) { linkedAtMs = input.linkedAtMs; return account; },
  }, new SessionService({
    async insert() {}, async insertForCredential() { return false; },
    async findActive() { return null; }, async remove() {},
  }, { now: () => 400 }, new WebCryptoSessionTokenSecurity()), { now: () => 200 }, { generate: () => 'generated-account-id' });

  const session = await socialAuth.login('google', 'google-123', account.email, account.displayName, 60_000);

  assert.equal(linkedAtMs, 200);
  assert.equal(session.expiresAtMs, 60_400);
});

test('social auth start persists a hashed state before requesting the provider URL', async () => {
  const sequence: string[] = [];
  let inserted: { hash: string; now: number; ttl: number } | null = null;
  const service = new StartSocialAuthService({
    async insert(hash, provider, now, ttl) {
      assert.equal(provider, 'google'); sequence.push('insert'); inserted = { hash, now, ttl };
    },
    async consume() { return null; }, async find() { return false; },
  }, {
    id: 'google',
    configured() { sequence.push('configured'); return true; },
    async authorizationUrl(state) { sequence.push('authorization-url'); assert.equal(state, 'opaque-state'); return 'https://accounts.example.test/auth'; },
    async exchange() { assert.fail('Start does not exchange an identity'); },
  }, {
    create() { sequence.push('create'); return 'opaque-state'; },
    async hash(state) { sequence.push('hash'); assert.equal(state, 'opaque-state'); return 'state-hash'; },
  }, { now: () => 1234 });

  const result = await service.execute();

  assert.deepEqual(result, { state: 'opaque-state', stateHash: 'state-hash', authorizationUrl: 'https://accounts.example.test/auth' });
  assert.deepEqual(sequence, ['configured', 'create', 'hash', 'insert', 'authorization-url']);
  assert.deepEqual(inserted, { hash: 'state-hash', now: 1234, ttl: 600_000 });
});

test('OAuth state infrastructure retains the existing random state and SHA-256 URL-safe encoding', async () => {
  const security = new WebCryptoOAuthStateSecurity();
  const state = security.create();
  assert.match(state, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(await security.hash('opaque-state'), 'kJLmn12Yh4nC6E-mHfPe1SFwMe5nB5grmSBoXefn118');
});

test('social auth start route returns the provider redirect and the state binding cookie', async () => {
  const stateStore = {
    async insert() {}, async consume() { return null; }, async find() { return false; },
  };
  const provider = {
    id: 'google',
    configured() { return true; }, async authorizationUrl(state: string) { return 'https://accounts.example.test/auth?state=' + state; },
    async exchange() { assert.fail('Start does not exchange an identity'); },
  };
  const stateSecurity = {
    create: () => 'opaque-state', async hash(state: string) { assert.equal(state, 'opaque-state'); return 's'.repeat(43); },
  };
  const clock = { now: () => 1234 };
  const startSocialAuth = new StartSocialAuthService(stateStore, provider, stateSecurity, clock);
  const socialAuth = new SocialAuthService({ async resolve() { throw new Error('Callback is not used'); } },
    new SessionService({ async insert() {}, async insertForCredential() { return false; }, async findActive() { return null; }, async remove() {} }, { now: () => 1234 }, new WebCryptoSessionTokenSecurity()),
    { now: () => 1234 }, { generate: () => 'generated-account-id' });
  const completeSocialAuth = new CompleteSocialAuthService(stateStore, provider, stateSecurity, socialAuth, clock);

  const response = await handleSocialAuthRequest(new Request('https://localhost:5173/api/auth/google/start'), {
    startSocialAuth, completeSocialAuth,
    applicationOrigin: 'https://localhost:5173', sessionTtlSeconds: '86400',
  });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), 'https://accounts.example.test/auth?state=opaque-state');
  assert.match(response.headers.get('Set-Cookie') ?? '', new RegExp(`${oauthStateCookieName}=${'s'.repeat(43)}`));
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('social auth callback route redirects after issuing a session and clears the OAuth state cookie', async () => {
  const stateHash = 'h'.repeat(43);
  const stateStore = {
    async insert() {}, async find(hash: string) { return hash === stateHash; },
    async consume(hash: string) { return hash === stateHash ? 'consumed' : null; },
  };
  const provider = {
    id: 'google',
    configured() { return true; }, async authorizationUrl() { return 'unused'; },
    async exchange() {
      return { subject: 'subject-1', email: 'person@example.test', displayName: 'Person', emailVerified: true as const };
    },
  };
  const stateSecurity = { create: () => 'unused', async hash(state: string) { assert.equal(state, 'oauth-state'); return stateHash; } };
  const clock = { now: () => 1_000 };
  const socialAuth = new SocialAuthService({
    async resolve(input) {
      return { id: 'account-1', email: input.email, displayName: input.displayName, lastName: null, phone: null, createdAtMs: 1, emailVerifiedAtMs: 1 };
    },
  }, new SessionService({ async insert() {}, async insertForCredential() { return false; }, async findActive() { return null; }, async remove() {} }, clock, new WebCryptoSessionTokenSecurity()), clock,
    { generate: () => 'generated-account-id' });
  const security = stateSecurity;
  const startSocialAuth = new StartSocialAuthService(stateStore, provider, security, clock);
  const completeSocialAuth = new CompleteSocialAuthService(stateStore, provider, security, socialAuth, clock);
  const response = await handleSocialAuthRequest(new Request('https://localhost:5173/api/auth/google/callback?state=oauth-state&code=authorization-code', {
    headers: { Cookie: `${oauthStateCookieName}=${stateHash}`, Origin: 'https://localhost:5173' },
  }), {
    startSocialAuth, completeSocialAuth, applicationOrigin: 'https://localhost:5173', sessionTtlSeconds: '60',
  });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), 'https://localhost:5173/#groups');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const cookies = response.headers.get('Set-Cookie') ?? '';
  assert.match(cookies, new RegExp(`${oauthStateCookieName}=;`));
  assert.match(cookies, /__Host-tocaregalo_session=/);
  assert.match(cookies, /Max-Age=60/);
});

test('verified account adoption rejects an account whose email changes between lookup and batch', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE accounts (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
    last_name TEXT, phone TEXT, created_at_ms INTEGER NOT NULL,
    email_verified_at_ms INTEGER
  ); CREATE TABLE social_accounts (
    provider TEXT NOT NULL, subject TEXT NOT NULL, account_id TEXT NOT NULL,
    email TEXT NOT NULL, linked_at_ms INTEGER NOT NULL,
    PRIMARY KEY(provider, subject), UNIQUE(provider, account_id)
  );`);
  db.prepare(`INSERT INTO accounts VALUES (?, ?, ?, NULL, NULL, ?, ?)`)
    .run('existing', 'old@example.test', 'Old', 100, 100);
  let changed = false;
  const database = socialDatabaseFixture(db, () => {
    if (!changed) {
      changed = true;
      db.prepare('UPDATE accounts SET email=? WHERE id=?').run('new@example.test', 'existing');
    }
  });
  const repository = new SocialAccountsRepository(database);
  await assert.rejects(repository.resolve({
    provider: 'google', subject: 'google-race', email: 'old@example.test',
    displayName: 'Old', linkedAtMs: 200, newAccountId: 'new-social-account',
  }), SocialAccountAdoptionError);
  assert.equal(db.prepare('SELECT count(*) AS count FROM social_accounts').get()?.count, 0);
  assert.equal(db.prepare('SELECT email FROM accounts WHERE id=?').get('existing')?.email, 'new@example.test');
  db.close();
});

test('verified account adoption rejects verification being cleared between lookup and batch', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE accounts (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
    last_name TEXT, phone TEXT, created_at_ms INTEGER NOT NULL,
    email_verified_at_ms INTEGER
  ); CREATE TABLE social_accounts (
      provider TEXT NOT NULL, subject TEXT NOT NULL, account_id TEXT NOT NULL,
      email TEXT NOT NULL, linked_at_ms INTEGER NOT NULL,
      PRIMARY KEY(provider, subject), UNIQUE(provider, account_id)
    );`);
    db.prepare(`INSERT INTO accounts VALUES (?, ?, ?, NULL, NULL, ?, ?)`)
      .run('existing', 'verified@example.test', 'Verified', 100, 100);
    let changed = false;
    const database = socialDatabaseFixture(db, () => {
      if (!changed) {
        changed = true;
        db.prepare('UPDATE accounts SET email_verified_at_ms=NULL WHERE id=?').run('existing');
      }
    });
    const repository = new SocialAccountsRepository(database);
    await assert.rejects(repository.resolve({
      provider: 'google', subject: 'google-race', email: 'verified@example.test',
      displayName: 'Verified', linkedAtMs: 200, newAccountId: 'new-social-account',
    }), SocialAccountAdoptionError);
    assert.equal(db.prepare('SELECT count(*) AS count FROM social_accounts').get()?.count, 0);
    assert.equal(db.prepare('SELECT email_verified_at_ms AS value FROM accounts WHERE id=?').get('existing')?.value, null);
    db.close();
});

test('verified account adoption rechecks account ID and provider email atomically', async () => {
  const db: PersistenceDatabase = {
    prepare(sql: string) {
      let bound: unknown[] = [];
      return {
        bind(...values: unknown[]) { bound = values; return this; },
        async first<T>() {
          if (sql.includes('FROM accounts a WHERE a.email = ?')) {
            return {
              id: 'account-a', email: 'old@example.test', displayName: 'Old',
              lastName: null, phone: null, createdAtMs: 100, emailVerifiedAtMs: 100,
            } as T;
          }
          return null as T | null;
        },
        async all<T>() { return { results: [] as T[] }; },
      };
    },
    async batch(statements: readonly unknown[]) {
      void statements;
      return [
        { success: true, results: [] },
        { success: true, results: [] },
      ];
    },
  };
  const repository = new SocialAccountsRepository(db);
  await assert.rejects(repository.resolve({
    provider: 'google',
    subject: 'google-race',
    email: 'old@example.test',
    displayName: 'Old',
    linkedAtMs: 200,
    newAccountId: 'new-social-account',
  }), SocialAccountAdoptionError);
});

test('unverified existing accounts cannot be adopted by Google social login', async () => {
  const account = {
    id: 'attacker-account', email: 'victim@example.test', displayName: 'Victim',
    lastName: null, phone: null, createdAtMs: 100, emailVerifiedAtMs: null,
  };
  const db: PersistenceDatabase = {
    prepare(sql: string) {
      let bound: unknown[] = [];
      return {
        bind(...values: unknown[]) { bound = values; return this; },
        async first<T>() {
          if (sql.includes('FROM accounts a WHERE a.email = ?')) return account as T;
          return null as T | null;
        },
        async all<T>() { return { results: [] as T[] }; },
      };
    },
    async batch() { return []; },
  };
  const repository = new SocialAccountsRepository(db);
  await assert.rejects(repository.resolve({
    provider: 'google',
    subject: 'google-victim',
    email: 'victim@example.test',
    displayName: 'Victim',
    linkedAtMs: 200,
    newAccountId: 'new-social-account',
  }), SocialAccountAdoptionError);
});

test('OAuth callback rejects a state cookie mismatch and clears the browser binding', async () => {
  let exchangeCalls = 0;
  const google = new GoogleSocialAuth({
    GOOGLE_CLIENT_ID: 'client-id',
    GOOGLE_CLIENT_SECRET: 'client-secret',
    GOOGLE_REDIRECT_URI: 'https://localhost:5173/api/auth/google/callback',
  }, { now: () => 1_000 }, (async () => {
    exchangeCalls++;
    return Response.json({ error: 'must not call' }, { status: 400 });
  }) as typeof fetch);
  const state = 'attacker-state';
  const hashSecurity = new WebCryptoOAuthStateSecurity();
  const stateHash = await hashSecurity.hash(state);
  const anotherStateHash = await hashSecurity.hash('original-browser-state');
  assert.notEqual(stateHash, anotherStateHash);
  assert.equal(anotherStateHash.length, 43);
  const db: PersistenceDatabase = {
    prepare(sql: string) {
      let bound: unknown[] = [];
      return {
        bind(...values: unknown[]) { bound = values; return this; },
        async first<T>() {
          if (sql.includes('SELECT state_hash AS stateHash FROM oauth_states')) {
            return bound[0] === stateHash
              ? { stateHash } as T
              : null as T | null;
          }
          return null as T | null;
        },
        async all<T>() { return { results: [] as T[] }; },
      };
    },
    async batch() { return []; },
  };
  const oauthStates = new OAuthStatesRepository(db);
  const socialAuth = new SocialAuthService(
    { async resolve() { throw new Error('must not resolve'); } },
    new SessionService({ insert: async () => {}, insertForCredential: async () => false,
      findActive: async () => null, remove: async () => {} }, { now: () => 100 }, new WebCryptoSessionTokenSecurity()), new SystemClock(),
    { generate: () => 'generated-account-id' },
  );
  const stateSecurity = new WebCryptoOAuthStateSecurity();
  const startSocialAuth = new StartSocialAuthService(oauthStates, google, stateSecurity, new SystemClock());
  const completeSocialAuth = new CompleteSocialAuthService(oauthStates, google, stateSecurity, socialAuth, new SystemClock());
  assert.equal(await oauthStates.find(stateHash, 'google', 100), true);
  const response = await handleSocialAuthRequest(new Request(
    `https://localhost:5173/api/auth/google/callback?state=${state}&code=synthetic`,
    { headers: { Cookie: `${oauthStateCookieName}=${anotherStateHash}`, Origin: 'https://localhost:5173' } },
  ), {
    startSocialAuth,
    completeSocialAuth,
    applicationOrigin: 'https://localhost:5173',
    sessionTtlSeconds: '86400',
  });
  assert.equal(response.status, 400);
  assert.equal(exchangeCalls, 0);
  assert.equal(response.headers.get('Set-Cookie'), expiredOAuthStateCookie());
  assert.equal(stateHash.length, 43);
});

test('OAuth provider failures map neutral application reasons to existing HTTP statuses', async () => {
  const binding = 'b'.repeat(43);
  for (const [reason, expectedStatus] of [['invalid', 401], ['unavailable', 503]] as const) {
    const response = await handleSocialAuthRequest(new Request(
      'https://localhost:5173/api/auth/google/callback?state=state&code=code',
      { headers: { Cookie: `${oauthStateCookieName}=${binding}` } },
    ), {
      startSocialAuth: { async execute() { return null; } },
      completeSocialAuth: { async execute() { return { kind: 'provider-error', reason }; } },
      applicationOrigin: 'https://localhost:5173',
      sessionTtlSeconds: '60',
    });
    assert.equal(response.status, expectedStatus);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), { error: 'Social authentication unavailable' });
  }
});

test('OAuth callback presents a neutral unavailable outcome without provider details', async () => {
  const response = await handleSocialAuthRequest(new Request(
    'https://localhost:5173/api/auth/google/callback?state=state&code=code',
    { headers: { Cookie: `${oauthStateCookieName}=${'b'.repeat(43)}` } },
  ), {
    startSocialAuth: { async execute() { return null; } },
    completeSocialAuth: { async execute() { return { kind: 'unavailable' }; } },
    applicationOrigin: 'https://localhost:5173',
    sessionTtlSeconds: '60',
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'Authentication unavailable' });
  assert.equal(response.headers.get('Set-Cookie'), expiredOAuthStateCookie());
});
