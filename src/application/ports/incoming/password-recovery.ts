export interface PasswordRecoveryActions {
  request(identifier: string, lifetimeMs: number): Promise<void>;
  confirm(token: string, newPassword: string): Promise<boolean>;
}
