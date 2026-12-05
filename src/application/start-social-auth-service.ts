import type { Clock } from './ports/outgoing/clock.ts';
import type { OAuthStateSecurity } from './ports/outgoing/oauth-state-security.ts';
import type { OAuthStateStore } from './ports/outgoing/oauth-state-store.ts';
import type { SocialProvider } from './ports/outgoing/social-provider.ts';
import type { StartSocialAuth } from './ports/incoming/social-auth.ts';

export const oauthStateTtlMs = 10 * 60 * 1000;

export class StartSocialAuthService implements StartSocialAuth {
  private readonly states: OAuthStateStore;
  private readonly provider: SocialProvider;
  private readonly security: OAuthStateSecurity;
  private readonly clock: Clock;

  constructor(states: OAuthStateStore, provider: SocialProvider, security: OAuthStateSecurity, clock: Clock) {
    this.states = states;
    this.provider = provider;
    this.security = security;
    this.clock = clock;
  }

  async execute(): Promise<{ state: string; stateHash: string; authorizationUrl: string } | null> {
    if (!this.provider.configured()) return null;
    const state = this.security.create();
    const stateHash = await this.security.hash(state);
    await this.states.insert(stateHash, this.provider.id, this.clock.now(), oauthStateTtlMs);
    const authorizationUrl = await this.provider.authorizationUrl(state);
    return { state, stateHash, authorizationUrl };
  }
}
