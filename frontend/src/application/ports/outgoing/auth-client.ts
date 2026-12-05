import type { Account, ProfileUpdateInput, ProfileUpdateResult, RegistrationInput } from '../../models/account.ts';
export interface AuthClient {
  me(): Promise<Account>;
  startSocialLogin(provider: 'google'): void;
  login(identifier: string, password: string): Promise<void>;
  register(input: RegistrationInput): Promise<void>;
  recover(identifier: string): Promise<void>;
  reset(token: string, newPassword: string): Promise<void>;
  requestVerification(): Promise<void>;
  confirmVerification(token: string): Promise<void>;
  updateProfile(input: ProfileUpdateInput): Promise<ProfileUpdateResult>;
  logout(): Promise<void>;
}
