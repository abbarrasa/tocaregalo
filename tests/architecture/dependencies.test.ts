import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import test from 'node:test';

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : [];
  });
}

function vueFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? vueFiles(path) : path.endsWith('.vue') ? [path] : [];
  });
}

function imports(path: string): string[] {
  return [...readFileSync(path, 'utf8').matchAll(/\bfrom\s+['"]([^'"]+)['"]|\bimport\s*(?:type\s*)?['"]([^'"]+)['"]|\bimport\s*\(['"]([^'"]+)['"]\s*\)/g)]
    .map(match => match[1] ?? match[2] ?? match[3]);
}

type SourceLayer = 'domain' | 'application' | 'bootstrap' | 'worker' | `adapter:${string}`;

function layer(path: string): SourceLayer {
  const sourcePath = relative('src', path).split(sep);
  if (sourcePath[0] === 'domain' || sourcePath[0] === 'application' || sourcePath[0] === 'bootstrap') {
    return sourcePath[0];
  }
  if (sourcePath[0] === 'adapters' && sourcePath[1]) return `adapter:${sourcePath[1]}`;
  if (sourcePath.length === 1 && sourcePath[0] === 'worker.ts') return 'worker';
  throw new Error(`Unclassified source file: ${path}`);
}

function internalImport(path: string, specifier: string, sourceFiles: ReadonlySet<string>): string | null {
  if (!specifier.startsWith('.')) return null;
  const target = resolve(dirname(path), specifier);
  return sourceFiles.has(target) ? target : null;
}

function allowedDependency(source: SourceLayer, target: SourceLayer): boolean {
  if (source === 'domain') return target === 'domain';
  if (source === 'application') return target === 'application' || target === 'domain';
  if (source.startsWith('adapter:')) {
    return target === 'application' || target === 'domain' || target === source;
  }
  if (source === 'bootstrap') return target !== 'worker';
  return source === 'worker' && target === 'bootstrap';
}

function crossLayerCycles(graph: ReadonlyMap<string, readonly string[]>): string[][] {
  let nextIndex = 0;
  const indices = new Map<string, number>();
  const lowLinks = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const cycles: string[][] = [];

  function visit(path: string): void {
    const index = nextIndex++;
    indices.set(path, index);
    lowLinks.set(path, index);
    stack.push(path);
    onStack.add(path);

    for (const target of graph.get(path) ?? []) {
      if (!indices.has(target)) {
        visit(target);
        lowLinks.set(path, Math.min(lowLinks.get(path)!, lowLinks.get(target)!));
      } else if (onStack.has(target)) {
        lowLinks.set(path, Math.min(lowLinks.get(path)!, indices.get(target)!));
      }
    }

    if (lowLinks.get(path) !== indices.get(path)) return;
    const component: string[] = [];
    let member: string;
    do {
      member = stack.pop()!;
      onStack.delete(member);
      component.push(member);
    } while (member !== path);

    const layers = new Set(component.map(layer));
    const selfCycle = component.length === 1 && (graph.get(component[0]) ?? []).includes(component[0]);
    if ((component.length > 1 || selfCycle) && layers.size > 1) cycles.push(component);
  }

  for (const path of graph.keys()) if (!indices.has(path)) visit(path);
  return cycles;
}

function sourceDependencyGraph(sourceFiles: readonly string[]): Map<string, string[]> {
  const sourceSet = new Set(sourceFiles.map(path => resolve(path)));
  return new Map(sourceFiles.map(path => [resolve(path), imports(path)
    .map(specifier => internalImport(resolve(path), specifier, sourceSet))
    .filter((target): target is string => target !== null)]));
}

test('domain and application do not import concrete adapter layers', () => {
  const core = [...files('src/domain'), ...files('src/application')];
  const violations = core.flatMap(path => imports(path).filter(specifier =>
    /(?:^|\/)(?:adapters|http|persistence|infrastructure)(?:\/|$)/.test(specifier))
    .map(specifier => `${path}: ${specifier}`));
  assert.deepEqual(violations, []);
});

test('frontend application and Vue presentation stay independent of concrete adapters', () => {
  const applicationFiles = files('frontend/src/application');
  const applicationViolations = applicationFiles.flatMap(path => imports(path).filter(specifier =>
    /(?:^|\/)(?:adapters|vue|bootstrap)(?:\/|$)|^vue$|^@vue\//.test(specifier))
    .map(specifier => `${path}: ${specifier}`));
  const presentationFiles = vueFiles('frontend/src/presentation/vue');
  const presentationViolations = presentationFiles.flatMap(path => imports(path).filter(specifier =>
    /(?:^|\/)adapters(?:\/|$)/.test(specifier)).map(specifier => `${path}: ${specifier}`));
  assert.deepEqual(applicationViolations, []);
  assert.deepEqual(presentationViolations, []);
});

test('all source imports follow the approved layer dependency direction', () => {
  const sourceFiles = files('src');
  const sourceSet = new Set(sourceFiles.map(path => resolve(path)));
  const violations = sourceFiles.flatMap(path => imports(path).flatMap(specifier => {
    const target = internalImport(resolve(path), specifier, sourceSet);
    return target && !allowedDependency(layer(path), layer(target))
      ? [`${path} (${layer(path)}) -> ${target} (${layer(target)})`]
      : [];
  }));
  assert.deepEqual(violations, []);
});

test('source dependency graph has no cycles that cross architectural layers', () => {
  const graph = sourceDependencyGraph(files('src'));
  const cycles = crossLayerCycles(graph).map(component => component.sort().join(' -> '));
  assert.deepEqual(cycles, []);
});

test('domain and application do not expose Web Crypto key types', () => {
  const core = [...files('src/domain'), ...files('src/application')];
  const violations = core.filter(path => /\bCryptoKey\b/.test(readFileSync(path, 'utf8')));
  assert.deepEqual(violations, []);
});

test('only the runtime clock adapter reads the global clock', () => {
  const violations = files('src').filter(path => /\bDate\.now\s*\(/.test(readFileSync(path, 'utf8'))
    && path !== 'src/adapters/infrastructure/runtime/system-clock.ts');
  assert.deepEqual(violations, []);
  assert.match(readFileSync('src/adapters/infrastructure/runtime/system-clock.ts', 'utf8'), /Date\.now\s*\(/);
});

test('application use cases represent expected failures with typed errors', () => {
  const violations = files('src/application').filter(path => /\bthrow\s+new\s+Error\s*\(/.test(readFileSync(path, 'utf8')));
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
  assert.match(source, /ports\/incoming\/social-auth\.ts/);
  assert.match(source, /startSocialAuth: StartSocialAuth/);
  assert.match(source, /completeSocialAuth: CompleteSocialAuth/);
  assert.doesNotMatch(source, /(?:Start|Complete)SocialAuthService/);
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

test('social domain does not contain provider or HTTP failure classification', () => {
  const source = readFileSync('src/domain/social-auth.ts', 'utf8');
  assert.doesNotMatch(source, /\bSocialAuthError\b|\bstatus\s*:/);
  const incomingPort = readFileSync('src/application/ports/incoming/social-auth.ts', 'utf8');
  assert.doesNotMatch(incomingPort, /domain\/social-auth/);
  assert.match(incomingPort, /SocialProviderFailureReason/);
});

test('social application failure contracts do not expose provider implementation stages', () => {
  const errors = readFileSync('src/application/errors/social-auth-errors.ts', 'utf8');
  const incoming = readFileSync('src/application/ports/incoming/social-auth.ts', 'utf8');
  assert.match(errors, /SocialProviderFailureReason = 'invalid' \| 'unavailable'/);
  assert.doesNotMatch(errors + incoming, /\bstage\b|\bjwks\b|\bconfiguration\b/);
  assert.doesNotMatch(incoming, /provider-failure|cause:\s*unknown/);
});

test('application use cases collaborate through contracts instead of concrete service classes', () => {
  const authentication = readFileSync('src/application/authentication-service.ts', 'utf8');
  const socialAuth = readFileSync('src/application/social-auth-service.ts', 'utf8');
  const completeSocialAuth = readFileSync('src/application/complete-social-auth-service.ts', 'utf8');
  const sessionService = readFileSync('src/application/session-service.ts', 'utf8');
  assert.doesNotMatch(authentication, /from ['"]\.\/session-service\.ts['"]/);
  assert.doesNotMatch(socialAuth, /from ['"]\.\/session-service\.ts['"]/);
  assert.doesNotMatch(completeSocialAuth, /from ['"]\.\/(?:session|social-auth)-service\.ts['"]/);
  assert.match(authentication, /SessionIssuer/);
  assert.match(socialAuth, /SessionIssuer/);
  assert.match(socialAuth, /SocialIdentityLogin/);
  assert.match(completeSocialAuth, /SocialIdentityLogin/);
  assert.match(sessionService, /implements SessionActions, SessionIssuer/);
});

test('social account persistence receives generated IDs and does not use platform randomness', () => {
  const repository = readFileSync('src/adapters/persistence/d1/social-accounts-repository.ts', 'utf8');
  const service = readFileSync('src/application/social-auth-service.ts', 'utf8');
  assert.doesNotMatch(repository, /\bcrypto\.|randomUUID/);
  assert.match(repository, /newAccountId/);
  assert.match(service, /IdGenerator/);
});

test('HTTP adapters do not import concrete persistence or infrastructure adapters', () => {
  const http = files('src/adapters/http');
  const violations = http.flatMap(path => imports(path).filter(specifier =>
    /(?:^|\/)(?:persistence|infrastructure)(?:\/|$)/.test(specifier))
    .map(specifier => `${path}: ${specifier}`));
  assert.deepEqual(violations, []);
});

test('authentication and profile HTTP handlers depend on incoming application ports', () => {
  for (const path of ['src/adapters/http/auth-routes.ts', 'src/adapters/http/profile-routes.ts']) {
    const source = readFileSync(path, 'utf8');
    assert.doesNotMatch(source, /application\/(?:authentication-service|profile-service|auth-rate-limiter|session-service)\.ts/);
  }
  for (const path of ['src/adapters/http/email-verification-routes.ts', 'src/adapters/http/password-recovery-routes.ts']) {
    assert.doesNotMatch(readFileSync(path, 'utf8'), /application\/auth-rate-limiter\.ts/);
  }
  const authentication = readFileSync('src/adapters/http/auth-routes.ts', 'utf8');
  assert.match(authentication, /AuthenticationActions/);
  assert.match(authentication, /AuthenticationRateLimit/);
  const profile = readFileSync('src/adapters/http/profile-routes.ts', 'utf8');
  assert.match(profile, /ProfileActions/);
  assert.match(profile, /SessionActions/);
});

test('verification and recovery HTTP handlers depend on incoming application ports', () => {
  const verification = readFileSync('src/adapters/http/email-verification-routes.ts', 'utf8');
  const recovery = readFileSync('src/adapters/http/password-recovery-routes.ts', 'utf8');
  assert.doesNotMatch(verification, /application\/email-verification-service\.ts/);
  assert.doesNotMatch(recovery, /application\/password-recovery-service\.ts/);
  assert.match(verification, /EmailVerificationActions/);
  assert.match(recovery, /PasswordRecoveryActions/);
});

test('group and event HTTP handlers depend on incoming application ports', () => {
  const groups = readFileSync('src/adapters/http/group-routes.ts', 'utf8');
  const events = readFileSync('src/adapters/http/event-routes.ts', 'utf8');
  assert.doesNotMatch(groups, /application\/group-service\.ts/);
  assert.doesNotMatch(events, /application\/event-service\.ts/);
  assert.match(groups, /GroupActions/);
  assert.match(events, /EventActions/);
});

test('invitation HTTP handler depends on incoming application ports', () => {
  const invitations = readFileSync('src/adapters/http/invitation-routes.ts', 'utf8');
  assert.doesNotMatch(invitations, /application\/(?:invitation-service|invitation-management-service)\.ts/);
  assert.match(invitations, /InvitationActions/);
  assert.match(invitations, /InvitationManagementActions/);
  assert.match(invitations, /application\/errors\/invitation-errors\.ts/);
});

test('member HTTP handler depends on its incoming port and neutral application error', () => {
  const members = readFileSync('src/adapters/http/member-routes.ts', 'utf8');
  assert.doesNotMatch(members, /application\/member-service\.ts/);
  assert.match(members, /MemberActions/);
  assert.match(members, /application\/errors\/member-errors\.ts/);
});

test('recipient HTTP handler depends on its incoming application port', () => {
  const recipient = readFileSync('src/adapters/http/recipient-routes.ts', 'utf8');
  assert.doesNotMatch(recipient, /application\/recipient-service\.ts/);
  assert.match(recipient, /RecipientActions/);
});

test('event lifecycle HTTP handler depends on its incoming application port', () => {
  const lifecycle = readFileSync('src/adapters/http/event-lifecycle-routes.ts', 'utf8');
  assert.doesNotMatch(lifecycle, /application\/event-lifecycle-service\.ts/);
  assert.match(lifecycle, /EventLifecycleActions/);
});

test('HTTP handlers use the incoming session contract instead of SessionService', () => {
  const http = files('src/adapters/http');
  const violations = http.filter(path => imports(path).some(specifier =>
    specifier.endsWith('/application/session-service.ts')));
  assert.deepEqual(violations, []);
  for (const path of [
    'src/adapters/http/email-verification-routes.ts',
    'src/adapters/http/event-lifecycle-routes.ts',
    'src/adapters/http/event-routes.ts',
    'src/adapters/http/group-routes.ts',
    'src/adapters/http/invitation-routes.ts',
    'src/adapters/http/member-routes.ts',
    'src/adapters/http/recipient-routes.ts',
  ]) {
    assert.match(readFileSync(path, 'utf8'), /SessionActions/);
  }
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
  assert.match(source, /IdGenerator/);
  const repository = readFileSync('src/adapters/persistence/d1/email-verifications-repository.ts', 'utf8');
  assert.doesNotMatch(repository, /\bcrypto\.|randomUUID/);
});

test('invitation use case delegates challenge time to the application clock port', () => {
  const source = readFileSync('src/application/invitation-service.ts', 'utf8');
  assert.doesNotMatch(source, /Date\.now/);
  assert.match(source, /Clock/);
  assert.match(source, /IdGenerator/);
  const repository = readFileSync('src/adapters/persistence/d1/invitations-repository.ts', 'utf8');
  assert.doesNotMatch(repository, /\bcrypto\.|randomUUID/);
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
  assert.match(source, /IdGenerator/);
  const repository = readFileSync('src/adapters/persistence/d1/password-recoveries-repository.ts', 'utf8');
  assert.doesNotMatch(repository, /\bcrypto\.|randomUUID/);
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
