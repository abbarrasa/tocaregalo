import type { AuthCounterStore } from './ports/outgoing/auth-counter-store.ts';
import type { AuthRateKeyHasher } from './ports/outgoing/auth-rate-key-hasher.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { AuthenticationRateLimit } from './ports/incoming/authentication.ts';
import type { ContactRateLimit } from './ports/outgoing/contact.ts';

export const authWindowMs = 15 * 60_000;
export type { AuthCounterStore } from './ports/outgoing/auth-counter-store.ts';

export class AuthRateLimiter implements AuthenticationRateLimit, ContactRateLimit {
  private readonly store: AuthCounterStore;
  private readonly keyHasher: AuthRateKeyHasher;
  private readonly clock: Clock;
  constructor(store: AuthCounterStore, keyHasher: AuthRateKeyHasher, clock: Clock) {
    this.store = store; this.keyHasher = keyHasher; this.clock = clock;
  }

  private async consume(key: string, limit: number, windowStartMs: number): Promise<boolean> {
    const hash = await this.keyHasher.hash(key);
    return this.store.consume(hash, windowStartMs, limit);
  }

  async allowInvitation(ownerId: string, groupId: string, email: string): Promise<boolean> {
    const window = Math.floor(this.clock.now() / authWindowMs) * authWindowMs;
    if (!await this.consume('invitation:owner:' + ownerId, 30, window)) return false;
    return this.consume('invitation:recipient:' + JSON.stringify([groupId, email]), 5, window);
  }

  async allowInvitationSearch(ownerId: string): Promise<boolean> {
    const window = Math.floor(this.clock.now() / authWindowMs) * authWindowMs;
    return this.consume('invitation:search:owner:' + ownerId, 30, window);
  }

  async allowContact(ip: string): Promise<boolean> {
    const window = Math.floor(this.clock.now() / authWindowMs) * authWindowMs;
    return this.consume('contact:ip:' + ip, 5, window);
  }

  async allow(operation: 'register' | 'login' | 'verification-request' | 'verification-confirm' | 'recovery-request' | 'recovery-confirm', ip: string, identifier?: string): Promise<boolean> {
    const windowStartMs = Math.floor(this.clock.now() / authWindowMs) * authWindowMs;
    if (!await this.consume(operation + ':ip:' + ip, operation === 'register' ? 10 : 30, windowStartMs)) return false;
    return (operation !== 'login' && operation !== 'verification-request' && operation !== 'recovery-request') || identifier === undefined
      || this.consume(operation + ':identifier:' + identifier, 5, windowStartMs);
  }
}
