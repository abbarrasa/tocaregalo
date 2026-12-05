import type { Clock } from './ports/outgoing/clock.ts';
import type { OAuthStateSecurity } from './ports/outgoing/oauth-state-security.ts';
import type { OAuthStateStore } from './ports/outgoing/oauth-state-store.ts';
import type { SocialProvider } from './ports/outgoing/social-provider.ts';
import type { SocialIdentityLogin } from './ports/outgoing/social-identity-login.ts';
import type { CompleteSocialAuth, CompleteSocialAuthResult } from './ports/incoming/social-auth.ts';
import { SocialProviderError } from './errors/social-auth-errors.ts';

export class CompleteSocialAuthService implements CompleteSocialAuth {
  private readonly states: OAuthStateStore;
  private readonly provider: SocialProvider;
  private readonly security: OAuthStateSecurity;
  private readonly socialAuth: SocialIdentityLogin;
  private readonly clock: Clock;

  constructor(states: OAuthStateStore, provider: SocialProvider, security: OAuthStateSecurity,
    socialAuth: SocialIdentityLogin, clock: Clock) {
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
    if (!await this.states.find(stateHash, this.provider.id, this.clock.now())) return { kind: 'invalid' };

    let identity;
    try {
      identity = await this.provider.exchange(input.code);
    } catch (error) {
      if (error instanceof SocialProviderError) return { kind: 'provider-error', reason: error.reason };
      return { kind: 'unavailable' };
    }
    if (!await this.states.consume(stateHash, this.provider.id, this.clock.now())) return { kind: 'invalid' };

    const seconds = Number(input.sessionTtlSeconds);
    const lifetimeMs = seconds * 1000;
    const nowMs = this.clock.now();
    if (!Number.isSafeInteger(seconds) || seconds < 1 || !Number.isSafeInteger(lifetimeMs)
      || !Number.isSafeInteger(nowMs + lifetimeMs)) {
      return { kind: 'unavailable' };
    }
    const issued = await this.socialAuth.login(
      this.provider.id, identity.subject, identity.email, identity.displayName, lifetimeMs,
    );
    if (!issued) return { kind: 'unavailable' };
    const remainingMs = issued.expiresAtMs - this.clock.now();
    if (remainingMs <= 0) return { kind: 'unavailable' };
    return { kind: 'authenticated', token: issued.token, remainingMs };
  }
}
