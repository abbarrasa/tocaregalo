import type { SessionService } from './session-service.ts';
import type { Account } from './models/account.ts';
import type { SocialIdentityStore } from './ports/outgoing/social-identity-store.ts';

export { SocialAccountAdoptionError } from './errors/social-auth-errors.ts';
export type { SocialIdentityStore } from './ports/outgoing/social-identity-store.ts';

export class SocialAuthService {
  private readonly identities: SocialIdentityStore;
  private readonly sessions: SessionService;
  private readonly now: () => number;
  constructor(identities: SocialIdentityStore, sessions: SessionService, now: () => number = Date.now) {
    this.identities = identities;
    this.sessions = sessions;
    this.now = now;
  }

  async login(
    provider: 'google',
    subject: string,
    email: string,
    displayName: string,
    lifetimeMs: number,
  ) {
    const account = await this.identities.resolve({
      provider, subject, email, displayName, linkedAtMs: this.now(),
    });
    return this.sessions.issueForVerifiedAccount(account.id, lifetimeMs);
  }
}
