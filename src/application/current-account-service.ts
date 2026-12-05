import type { Account } from './models/account.ts';
import type { AccountStore } from './ports/outgoing/account-store.ts';
import type { CurrentAccountReader } from './ports/incoming/current-account.ts';

export class CurrentAccountService implements CurrentAccountReader {
  private readonly accounts: AccountStore;

  constructor(accounts: AccountStore) {
    this.accounts = accounts;
  }

  findSelf(accountId: string): Promise<Account | null> {
    return this.accounts.findSelf(accountId);
  }
}
