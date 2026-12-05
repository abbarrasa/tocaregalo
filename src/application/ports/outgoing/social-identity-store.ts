import type { Account } from '../../models/account.ts';
import type { SocialProviderId } from '../../../domain/social-auth.ts';

export interface SocialIdentityStore {
  resolve(input: {
    provider: SocialProviderId;
    subject: string;
    email: string;
    displayName: string;
    linkedAtMs: number;
    newAccountId: string;
  }): Promise<Account>;
}
