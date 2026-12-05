export interface PasswordRecoveryStore {
  issue(identifier: string, tokenHash: string, createdAtMs: number, expiresAtMs: number): Promise<{ email: string } | null>;
  invalidate(tokenHash: string): Promise<void>;
  isActive(tokenHash: string, nowMs: number): Promise<boolean>;
  consume(tokenHash: string, passwordHash: string, nowMs: number, consumptionId: string): Promise<boolean>;
}
