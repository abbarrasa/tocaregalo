import type { Account } from '../../models/account.ts';

export interface SocialIdentityStore {
  resolve(input: {
    provider: 'google';
    subject: string;
    email: string;
    displayName: string;
    linkedAtMs: number;
    newAccountId: string;
  }): Promise<Account>;
}
