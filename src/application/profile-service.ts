import type { ProfileUpdate } from '../domain/authentication.ts';
import type { PasswordHasher } from './ports/outgoing/password-hasher.ts';
import type { ProfileStore } from './ports/outgoing/profile-store.ts';
import type { ProfileAccount } from './models/account.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { ProfileActions } from './ports/incoming/authentication.ts';
import { ProfileConflictError, ProfilePasswordError } from './errors/authentication-errors.ts';

export { ProfileConflictError, ProfilePasswordError } from './errors/authentication-errors.ts';
export type { ProfileAccount } from './models/account.ts';
export type { ProfileStore } from './ports/outgoing/profile-store.ts';

export class ProfileService implements ProfileActions {
  private readonly store: ProfileStore;
  private readonly passwords: PasswordHasher;
  private readonly clock: Clock;
  constructor(store: ProfileStore, passwords: PasswordHasher, clock: Clock) {
    this.store = store;
    this.passwords = passwords;
    this.clock = clock;
  }

  async update(accountId: string, input: ProfileUpdate): Promise<{ account: ProfileAccount; passwordChanged: boolean }> {
    const profileSnapshot = await this.store.findProfile(accountId);
    if (!profileSnapshot) throw new ProfileConflictError({ email: 'La cuenta dejó de existir.' });
    let passwordHash: string | null = null;
    let credentialSnapshot: { passwordHash: string; revision: number } | null = null;
    if (input.newPassword !== null) {
      if (input.currentPassword === null) throw new ProfilePasswordError();
      const credential = await this.store.findCredential(accountId);
      if (!credential || !await this.passwords.verify(input.currentPassword, credential.passwordHash)) {
        throw new ProfilePasswordError();
      }
      credentialSnapshot = credential;
      passwordHash = await this.passwords.hash(input.newPassword);
    }
    const account = await this.store.update(accountId, input, passwordHash, credentialSnapshot,
      profileSnapshot.email, this.clock.now());
    return { account, passwordChanged: input.newPassword !== null };
  }
}
