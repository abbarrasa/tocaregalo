import type { SessionService } from './session-service.ts';
import type { SocialAuthService } from './social-auth-service.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { OAuthStateSecurity } from './ports/outgoing/oauth-state-security.ts';
import type { OAuthStateStore } from './ports/outgoing/oauth-state-store.ts';
import type { SocialProvider } from './ports/outgoing/social-provider.ts';
import { SocialAuthError } from '../domain/social-auth.ts';

export type CompleteSocialAuthResult =
  | { kind: 'invalid' }
  | { kind: 'unavailable' }
  | { kind: 'provider-error'; status: number; stage: SocialAuthError['stage'] }
  | { kind: 'provider-failure'; cause: unknown }
  | { kind: 'authenticated'; token: string; remainingMs: number };

export class CompleteSocialAuthService {
  private readonly states: OAuthStateStore;
  private readonly provider: SocialProvider;
  private readonly security: OAuthStateSecurity;
  private readonly socialAuth: SocialAuthService;
  private readonly clock: Clock;

  constructor(states: OAuthStateStore, provider: SocialProvider, security: OAuthStateSecurity,
    socialAuth: SocialAuthService, clock: Clock) {
    this.states = states;
    this.provider = provider;
    this.security = security;
    this.socialAuth = socialAuth;
    this.clock = clock;
  }

  async execute(input: {
    state: string;
    browserBinding: string | null;
    code: string;
    sessionTtlSeconds: string;
  }): Promise<CompleteSocialAuthResult> {
    const stateHash = await this.security.hash(input.state);
    if (!input.browserBinding || input.browserBinding !== stateHash) return { kind: 'invalid' };
    if (!await this.states.find(stateHash, 'google', this.clock.now())) return { kind: 'invalid' };

    let identity;
    try {
      identity = await this.provider.exchange(input.code);
    } catch (error) {
      if (error instanceof SocialAuthError) return { kind: 'provider-error', status: error.status, stage: error.stage };
      return { kind: 'provider-failure', cause: error };
    }
    if (!await this.states.consume(stateHash, 'google', this.clock.now())) return { kind: 'invalid' };

    const seconds = Number(input.sessionTtlSeconds);
    if (!Number.isSafeInteger(seconds) || seconds < 1 || !Number.isSafeInteger(seconds * 1000)) {
      return { kind: 'unavailable' };
    }
    const issued = await this.socialAuth.login(
      identity.provider, identity.subject, identity.email, identity.displayName, seconds * 1000,
    );
    if (!issued) return { kind: 'unavailable' };
    const remainingMs = issued.expiresAtMs - this.clock.now();
    if (remainingMs <= 0) return { kind: 'unavailable' };
    return { kind: 'authenticated', token: issued.token, remainingMs };
  }
}
