import type { ProfileUpdate, Registration } from '../../../domain/authentication.ts';
import type { ProfileAccount, RegisteredAccount } from '../../models/account.ts';
import type { IssuedSession } from '../../models/session.ts';

export interface AuthenticationActions {
  register(input: Registration): Promise<RegisteredAccount>;
  login(identifier: string, password: string, lifetimeMs: number): Promise<IssuedSession | null>;
}

export interface ProfileActions {
  update(accountId: string, input: ProfileUpdate): Promise<Readonly<{
    account: ProfileAccount;
    passwordChanged: boolean;
  }>>;
}

export type AuthenticationRateLimitOperation =
  | 'register'
  | 'login'
  | 'verification-request'
  | 'verification-confirm'
  | 'recovery-request'
  | 'recovery-confirm';

export interface AuthenticationRateLimit {
  allow(operation: AuthenticationRateLimitOperation, ip: string, identifier?: string): Promise<boolean>;
}
