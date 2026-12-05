import type { Account } from '../../models/account.ts';

export interface AccountStore {
  findSelf(accountId: string): Promise<Account | null>;
}
