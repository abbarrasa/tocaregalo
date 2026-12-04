import type { Account } from '../../models/account.ts';

export interface CurrentAccountReader {
  findSelf(accountId: string): Promise<Account | null>;
}
