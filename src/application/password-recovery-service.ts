import { isPasswordRecoveryToken } from '../domain/password-recovery.ts';
import { passwordInput } from '../domain/authentication.ts';
import { requireTimestamp } from '../domain/validation.ts';
import type { PasswordHasher } from './ports/outgoing/password-hasher.ts';
import type { PasswordRecoveryStore } from './ports/outgoing/recovery-store.ts';
import type { RecoverySender } from './ports/outgoing/message-senders.ts';
import type { RecoveryTokenSecurity } from './ports/outgoing/recovery-token-security.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { PasswordRecoveryActions } from './ports/incoming/password-recovery.ts';
import type { IdGenerator } from './ports/outgoing/id-generator.ts';

export type { PasswordRecoveryStore } from './ports/outgoing/recovery-store.ts';
export type { RecoverySender } from './ports/outgoing/message-senders.ts';

export class PasswordRecoveryService implements PasswordRecoveryActions {
  private readonly store: PasswordRecoveryStore;
  private readonly passwords: PasswordHasher;
  private readonly sender: RecoverySender;
  private readonly tokens: RecoveryTokenSecurity;
  private readonly clock: Clock;
  private readonly ids: IdGenerator;
  constructor(store: PasswordRecoveryStore, passwords: PasswordHasher, sender: RecoverySender,
    tokens: RecoveryTokenSecurity, clock: Clock, ids: IdGenerator) {
    this.store = store; this.passwords = passwords; this.sender = sender; this.tokens = tokens;
    this.clock = clock; this.ids = ids;
  }

  async request(identifier: string, lifetimeMs: number): Promise<void> {
    const createdAtMs = this.clock.now();
    requireTimestamp(createdAtMs);
    if (!Number.isSafeInteger(lifetimeMs) || lifetimeMs < 1000) throw new RangeError('Invalid recovery lifetime.');
    const expiresAtMs = createdAtMs + lifetimeMs;
    requireTimestamp(expiresAtMs);
    const token = this.tokens.create();
    const hash = await this.tokens.hash(token);
    const recipient = await this.store.issue(identifier, hash, createdAtMs, expiresAtMs);
    if (!recipient) return;
    try { await this.sender.send({ email: recipient.email, token, expiresAtMs }); }
    catch (error) { await this.store.invalidate(hash); throw error; }
  }

  async confirm(token: string, newPassword: string): Promise<boolean> {
    const password = passwordInput(newPassword);
    if (!isPasswordRecoveryToken(token)) return false;
    const hash = await this.tokens.hash(token);
    // Avoid spending a KDF on invalid tokens; consumption rechecks after hashing.
    if (!await this.store.isActive(hash, this.clock.now())) return false;
    return this.store.consume(hash, await this.passwords.hash(password), this.clock.now(), this.ids.generate());
  }
}
