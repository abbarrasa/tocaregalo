import type { Registration } from '../domain/authentication.ts';
import type { SessionIssuer } from './ports/outgoing/session-issuer.ts';
import type { RegisteredAccount } from './models/account.ts';
import type { CredentialStore } from './ports/outgoing/credential-store.ts';
import type { PasswordHasher } from './ports/outgoing/password-hasher.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { IdGenerator } from './ports/outgoing/id-generator.ts';
import type { AuthenticationActions } from './ports/incoming/authentication.ts';
import { RegistrationConflictError } from './errors/authentication-errors.ts';

export { RegistrationConflictError } from './errors/authentication-errors.ts';
export type { RegisteredAccount } from './models/account.ts';

export class AuthenticationService implements AuthenticationActions {
  private readonly credentials: CredentialStore;
  private readonly passwords: PasswordHasher;
  private readonly sessions: SessionIssuer;
  private readonly ids: IdGenerator;
  private readonly clock: Clock;

  constructor(credentials: CredentialStore, passwords: PasswordHasher, sessions: SessionIssuer, ids: IdGenerator, clock: Clock) {
    this.credentials = credentials; this.passwords = passwords; this.sessions = sessions; this.ids = ids; this.clock = clock;
  }

  async register(input: Registration): Promise<RegisteredAccount> {
    const account = { id: this.ids.generate(), email: input.email, displayName: input.name,
      lastName: input.lastName, phone: input.phone, createdAtMs: this.clock.now() };
    await this.credentials.create(account, await this.passwords.hash(input.password));
    return account;
  }

  async login(identifier: string, password: string, lifetimeMs: number) {
    const credential = await this.credentials.findCredential(identifier);
    // Unknown accounts still perform a full KDF to reduce credential-enumeration timing differences.
    const valid = await this.passwords.verify(password, credential?.passwordHash ?? null);
    if (!credential || !valid) return null;
    return this.sessions.issueForVerifiedAccount(credential.accountId, lifetimeMs, credential.passwordHash);
  }
}
