import type { Account } from './models/account.ts';
import type { SocialIdentityStore } from './ports/outgoing/social-identity-store.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { IdGenerator } from './ports/outgoing/id-generator.ts';
import type { SessionIssuer } from './ports/outgoing/session-issuer.ts';
import type { SocialIdentityLogin } from './ports/outgoing/social-identity-login.ts';
import type { SocialProviderId } from '../domain/social-auth.ts';

export { SocialAccountAdoptionError } from './errors/social-auth-errors.ts';
export type { SocialIdentityStore } from './ports/outgoing/social-identity-store.ts';

export class SocialAuthService implements SocialIdentityLogin {
  private readonly identities: SocialIdentityStore;
  private readonly sessions: SessionIssuer;
  private readonly clock: Clock;
  private readonly ids: IdGenerator;
  constructor(identities: SocialIdentityStore, sessions: SessionIssuer, clock: Clock, ids: IdGenerator) {
    this.identities = identities;
    this.sessions = sessions;
    this.clock = clock;
    this.ids = ids;
  }

  async login(
    provider: SocialProviderId,
    subject: string,
    email: string,
    displayName: string,
    lifetimeMs: number,
  ) {
    const account = await this.identities.resolve({
      provider, subject, email, displayName, linkedAtMs: this.clock.now(), newAccountId: this.ids.generate(),
    });
    return this.sessions.issueForVerifiedAccount(account.id, lifetimeMs);
  }
}
