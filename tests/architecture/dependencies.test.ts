import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : [];
  });
}

function imports(path: string): string[] {
  return [...readFileSync(path, 'utf8').matchAll(/\bfrom\s+['"]([^'"]+)['"]|\bimport\s*(?:type\s*)?['"]([^'"]+)['"]|\bimport\s*\(['"]([^'"]+)['"]\s*\)/g)]
    .map(match => match[1] ?? match[2] ?? match[3]);
}

test('domain and application do not import concrete adapter layers', () => {
  const core = [...files('src/domain'), ...files('src/application')];
  const violations = core.flatMap(path => imports(path).filter(specifier =>
    /(?:^|\/)(?:adapters|http|persistence|infrastructure)(?:\/|$)/.test(specifier))
    .map(specifier => `${path}: ${specifier}`));
  assert.deepEqual(violations, []);
});

test('domain and application do not expose Web Crypto key types', () => {
  const core = [...files('src/domain'), ...files('src/application')];
  const violations = core.filter(path => /\bCryptoKey\b/.test(readFileSync(path, 'utf8')));
  assert.deepEqual(violations, []);
});

test('domain and application typecheck without platform globals or external package imports', () => {
  const config = JSON.parse(readFileSync('tsconfig.core.json', 'utf8')) as {
    compilerOptions: { lib: string[]; types: string[] };
    include: string[];
  };
  assert.deepEqual(config.compilerOptions.lib, ['ES2023']);
  assert.deepEqual(config.compilerOptions.types, []);
  assert.deepEqual(config.include, ['src/domain/**/*.ts', 'src/application/**/*.ts']);

  const core = [...files('src/domain'), ...files('src/application')];
  const violations = core.flatMap(path => imports(path).filter(specifier => !specifier.startsWith('.'))
    .map(specifier => `${path}: ${specifier}`));
  assert.deepEqual(violations, []);
});

test('social HTTP adapter depends on application ports instead of concrete infrastructure or persistence', () => {
  const source = readFileSync('src/adapters/http/social-auth-routes.ts', 'utf8');
  assert.doesNotMatch(source, /(?:infrastructure|persistence)/);
  assert.match(source, /StartSocialAuthService/);
  assert.match(source, /CompleteSocialAuthService/);
  assert.doesNotMatch(source, /getRandomValues|oauthStates\.(?:insert|find|consume)|google\.exchange|socialAuth\.login/);
});

test('social callback use case uses injected state, provider and clock contracts', () => {
  const source = readFileSync('src/application/complete-social-auth-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now|fetch\(|crypto\./);
  assert.match(source, /OAuthStateStore/);
  assert.match(source, /OAuthStateSecurity/);
  assert.match(source, /SocialProvider/);
  assert.match(source, /Clock/);
});

test('HTTP adapters do not import concrete persistence or infrastructure adapters', () => {
  const http = files('src/adapters/http');
  const violations = http.flatMap(path => imports(path).filter(specifier =>
    /(?:^|\/)(?:persistence|infrastructure)(?:\/|$)/.test(specifier))
    .map(specifier => `${path}: ${specifier}`));
  assert.deepEqual(violations, []);
});

test('email verification domain policy does not use platform cryptography', () => {
  const source = readFileSync('src/domain/email-verification.ts', 'utf8');
  assert.doesNotMatch(source, /\bcrypto\b|TextEncoder|TextDecoder/);
});

test('password recovery domain policy does not use platform cryptography', () => {
  const source = readFileSync('src/domain/password-recovery.ts', 'utf8');
  assert.doesNotMatch(source, /\bcrypto\b|TextEncoder|TextDecoder/);
});

test('invitation domain policy does not use platform cryptography', () => {
  const source = readFileSync('src/domain/invitations.ts', 'utf8');
  assert.doesNotMatch(source, /\bcrypto\b|TextEncoder|TextDecoder/);
});

test('event use case delegates identifier generation to its application port', () => {
  const source = readFileSync('src/application/event-service.ts', 'utf8');
  assert.doesNotMatch(source, /\bcrypto\.|randomUUID/);
  assert.match(source, /IdGenerator/);
});

test('event use case delegates time to its application clock port', () => {
  const source = readFileSync('src/application/event-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('invitation management use case delegates time to its application clock port', () => {
  const source = readFileSync('src/application/invitation-management-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('group use case delegates time and ID generation to application ports', () => {
  const source = readFileSync('src/application/group-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now|\bcrypto\.|randomUUID/);
  assert.match(source, /Clock/);
  assert.match(source, /IdGenerator/);
});

test('authentication use case delegates time and ID generation to application ports', () => {
  const source = readFileSync('src/application/authentication-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now|\bcrypto\.|randomUUID/);
  assert.match(source, /Clock/);
  assert.match(source, /IdGenerator/);
});

test('member use case delegates removal time to the application clock port', () => {
  const source = readFileSync('src/application/member-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('scheduled event use case delegates cutoff and retry time to the application clock port', () => {
  const source = readFileSync('src/application/scheduled-event-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('email verification use case delegates challenge time to the application clock port', () => {
  const source = readFileSync('src/application/email-verification-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('invitation use case delegates challenge time to the application clock port', () => {
  const source = readFileSync('src/application/invitation-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('profile use case delegates update time to the application clock port', () => {
  const source = readFileSync('src/application/profile-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('auth rate limiter delegates key hashing to an application port', () => {
  const source = readFileSync('src/application/auth-rate-limiter.ts', 'utf8');
  assert.doesNotMatch(source, /\bcrypto\b|TextEncoder|TextDecoder|Date\.now/);
  assert.match(source, /AuthRateKeyHasher/);
  assert.match(source, /Clock/);
});

test('draw notification use case delegates lease ID generation to an application port', () => {
  const source = readFileSync('src/application/draw-notification-service.ts', 'utf8');
  assert.doesNotMatch(source, /\bcrypto\b|randomUUID/);
  assert.match(source, /IdGenerator/);
});

test('draw notification use case delegates time to its application clock port', () => {
  const source = readFileSync('src/application/draw-notification-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('event lifecycle use case delegates time to its application clock port', () => {
  const source = readFileSync('src/application/event-lifecycle-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('password recovery use case delegates time to its application clock port', () => {
  const source = readFileSync('src/application/password-recovery-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('session use case delegates time to its application clock port', () => {
  const source = readFileSync('src/application/session-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('social authentication use case delegates link time to its application clock port', () => {
  const source = readFileSync('src/application/social-auth-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
});

test('event lifecycle use case delegates draw ID generation to an application port', () => {
  const source = readFileSync('src/application/event-lifecycle-service.ts', 'utf8');
  assert.doesNotMatch(source, /\bcrypto\.|randomUUID/);
  assert.match(source, /IdGenerator/);
});

test('D1 repositories do not import other repositories', () => {
  const repositories = files('src/adapters/persistence/d1').filter(path => path.endsWith('-repository.ts'));
  const violations = repositories.flatMap(path => imports(path).filter(specifier =>
    /(?:^|\/)(?:accounts|auth-counters|credentials|draw-notifications|draw|email-verifications|event-lifecycle|event-processing|groups|invitations|members|oauth-states|password-recoveries|recipients|sessions|social-accounts)-repository(?:\.ts)?$/.test(specifier))
    .map(specifier => `${path}: ${specifier}`));
  assert.deepEqual(violations, []);
});

test('group and event persistence responsibilities live in separate repositories', () => {
  const groups = readFileSync('src/adapters/persistence/d1/groups-repository.ts', 'utf8');
  const events = readFileSync('src/adapters/persistence/d1/events-repository.ts', 'utf8');
  assert.match(groups, /implements GroupStore/);
  assert.doesNotMatch(groups, /EventStore|createEvent|findEventForAccount|listEventsForAccount/);
  assert.match(events, /implements EventStore/);
});
