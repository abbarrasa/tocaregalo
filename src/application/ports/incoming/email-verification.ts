export interface EmailVerificationActions {
  request(accountId: string, lifetimeMs: number): Promise<boolean>;
  confirm(token: string): Promise<boolean>;
}
