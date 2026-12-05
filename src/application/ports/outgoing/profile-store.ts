import type { ProfileUpdate } from '../../../domain/authentication.ts';
import type { ProfileAccount } from '../../models/account.ts';

export interface ProfileStore {
  findCredential(accountId: string): Promise<{ passwordHash: string; revision: number } | null>;
  findProfile(accountId: string): Promise<ProfileAccount | null>;
  update(accountId: string, input: ProfileUpdate, passwordHash: string | null,
    credential: { passwordHash: string; revision: number } | null,
    previousEmail: string, nowMs: number): Promise<ProfileAccount>;
}
