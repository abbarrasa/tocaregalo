import { isEmailVerificationToken } from '../domain/email-verification.ts';
import { requireId, requireTimestamp } from '../domain/validation.ts';
import type { EmailVerificationStore } from './ports/outgoing/email-verification-store.ts';
import type { VerificationSender } from './ports/outgoing/verification-sender.ts';
import type { VerificationTokenSecurity } from './ports/outgoing/verification-token-security.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { EmailVerificationActions } from './ports/incoming/email-verification.ts';

export { VerificationDeliveryError } from './errors/verification-errors.ts';
export type { EmailVerificationStore } from './ports/outgoing/email-verification-store.ts';
export type { VerificationMessage, VerificationSender } from './ports/outgoing/verification-sender.ts';

export class EmailVerificationService implements EmailVerificationActions {
  private readonly store: EmailVerificationStore;
  private readonly sender: VerificationSender;
  private readonly tokens: VerificationTokenSecurity;
  private readonly clock: Clock;
  constructor(store: EmailVerificationStore, sender: VerificationSender, tokens: VerificationTokenSecurity, clock: Clock) {
    this.store = store; this.sender = sender; this.tokens = tokens; this.clock = clock;
  }

  async request(accountId: string, lifetimeMs: number): Promise<boolean> {
    requireId(accountId);
    const createdAtMs = this.clock.now();
    requireTimestamp(createdAtMs);
    if (!Number.isSafeInteger(lifetimeMs) || lifetimeMs < 1000) throw new RangeError('Invalid verification lifetime.');
    const expiresAtMs = createdAtMs + lifetimeMs;
    requireTimestamp(expiresAtMs);
    const token = this.tokens.create();
    const tokenHash = await this.tokens.hash(token);
    const target = await this.store.issue(accountId, tokenHash, createdAtMs, expiresAtMs);
    if (!target) return false;
    try {
      await this.sender.send({ email: target.email, token, expiresAtMs });
    } catch (error) {
      // A failed earlier send must not erase a newer challenge issued concurrently.
      await this.store.invalidate(accountId, tokenHash);
      throw error;
    }
    return true;
  }

  async confirm(token: string): Promise<boolean> {
    if (!isEmailVerificationToken(token)) return false;
    const nowMs = this.clock.now();
    requireTimestamp(nowMs);
    return this.store.consume(await this.tokens.hash(token), nowMs);
  }
}
