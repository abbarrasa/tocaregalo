import type { RegisteredAccount } from '../../models/account.ts';

export interface CredentialStore {
  create(account: RegisteredAccount, passwordHash: string): Promise<void>;
  findCredential(identifier: string): Promise<{ accountId: string; passwordHash: string } | null>;
}
