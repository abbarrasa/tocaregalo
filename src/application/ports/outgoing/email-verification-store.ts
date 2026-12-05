export interface EmailVerificationStore {
  issue(accountId: string, tokenHash: string, createdAtMs: number, expiresAtMs: number): Promise<{ email: string } | null>;
  invalidate(accountId: string, tokenHash: string): Promise<void>;
  consume(tokenHash: string, nowMs: number, consumptionId: string): Promise<boolean>;
}
