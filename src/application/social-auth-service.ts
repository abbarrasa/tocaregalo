import type { SessionService } from './session-service.ts';
import type { Account } from './models/account.ts';
import type { SocialIdentityStore } from './ports/outgoing/social-identity-store.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { IdGenerator } from './ports/outgoing/id-generator.ts';

export { SocialAccountAdoptionError } from './errors/social-auth-errors.ts';
export type { SocialIdentityStore } from './ports/outgoing/social-identity-store.ts';

export class SocialAuthService {
  private readonly identities: SocialIdentityStore;
  private readonly sessions: SessionService;
  private readonly clock: Clock;
  private readonly ids: IdGenerator;
  constructor(identities: SocialIdentityStore, sessions: SessionService, clock: Clock, ids: IdGenerator) {
    this.identities = identities;
    this.sessions = sessions;
    this.clock = clock;
    this.ids = ids;
  }

  async login(
    provider: 'google',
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
