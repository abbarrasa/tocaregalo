import { isSessionToken } from '../domain/session.ts';
import { requireId, requireTimestamp } from '../domain/validation.ts';
import type { Session } from './models/session.ts';
import type { SessionStore } from './ports/outgoing/session-store.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { SessionActions } from './ports/incoming/sessions.ts';
import type { SessionTokenSecurity } from './ports/outgoing/session-token-security.ts';
import type { SessionIssuer } from './ports/outgoing/session-issuer.ts';

export type { Session } from './models/session.ts';
export type { SessionStore } from './ports/outgoing/session-store.ts';

export class SessionService implements SessionActions, SessionIssuer {
  private readonly store: SessionStore;
  private readonly clock: Clock;
  private readonly tokenSecurity: SessionTokenSecurity;
  constructor(store: SessionStore, clock: Clock, tokenSecurity: SessionTokenSecurity) {
    this.store = store;
    this.clock = clock;
    this.tokenSecurity = tokenSecurity;
  }

  // Trusted internal boundary: the caller must have verified account ownership.
  // No HTTP endpoint exposes this operation. Each issue generates a fresh token.
  async issueForVerifiedAccount(accountId: string, lifetimeMs: number): Promise<{ token: string; csrfToken: string; expiresAtMs: number }>;
  async issueForVerifiedAccount(accountId: string, lifetimeMs: number, passwordHash: string): Promise<{ token: string; csrfToken: string; expiresAtMs: number } | null>;
  async issueForVerifiedAccount(accountId: string, lifetimeMs: number, passwordHash?: string) {
    requireId(accountId);
    const createdAtMs = this.clock.now();
    requireTimestamp(createdAtMs);
    if (!Number.isSafeInteger(lifetimeMs) || lifetimeMs < 1000) throw new RangeError('Invalid session lifetime.');
    const expiresAtMs = createdAtMs + lifetimeMs;
    requireTimestamp(expiresAtMs);
    const token = this.tokenSecurity.create();
    const tokenHash = await this.tokenSecurity.hash(token);
    const session = { tokenHash, accountId, createdAtMs, expiresAtMs };
    if (passwordHash === undefined) await this.store.insert(session);
    else if (!await this.store.insertForCredential(session, passwordHash)) return null;
    return { token, csrfToken: await this.tokenSecurity.csrfToken(token), expiresAtMs };
  }

  async authenticate(token: string | null): Promise<Session | null> {
    if (!token || !isSessionToken(token)) return null;
    const nowMs = this.clock.now();
    requireTimestamp(nowMs);
    return this.store.findActive(await this.tokenSecurity.hash(token), nowMs);
  }

  async revoke(token: string): Promise<void> {
    if (isSessionToken(token)) await this.store.remove(await this.tokenSecurity.hash(token));
  }

  csrfToken(token: string): Promise<string> {
    if (!isSessionToken(token)) throw new RangeError('Invalid session token.');
    return this.tokenSecurity.csrfToken(token);
  }
}
