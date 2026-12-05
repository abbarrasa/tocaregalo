import { ApplicationError } from '../../src/application/errors/application-error.ts';
import type { ApplicationClients } from '../../src/application/ports/outgoing/application-clients.ts';
import type { Account } from '../../src/application/models/account.ts';
import type { GroupEvent } from '../../src/application/models/event.ts';
import type { ApplicationErrorKind } from '../../src/application/errors/application-error.ts';

const unavailable = () => new ApplicationError('unavailable');
const emptyPage = { items: [], nextCursor: null } as const;
const account: Account = { id: 'test', email: 'test@example.test', displayName: 'Test', lastName: null, phone: null, emailVerifiedAtMs: null };
const event: GroupEvent = { id: 'test', groupId: 'test', createdAtMs: 1, closureAtMs: null };

export function apiError(status: number, code: string | null = null, fields: Readonly<Record<string, string>> = {}): ApplicationError {
  const kind: ApplicationErrorKind = status === 0 ? 'network' : status === 400 ? 'invalid' : status === 401 ? 'unauthorized'
    : status === 403 ? 'forbidden' : status === 404 ? 'not-found' : status === 409 ? 'conflict'
      : status === 413 ? 'too-large' : status === 429 ? 'rate-limited' : 'unavailable';
  return new ApplicationError(kind, fields, code);
}

export function testClientSet(overrides: Partial<ApplicationClients>): ApplicationClients {
  return {
    auth: {
      async me() { return account; }, startSocialLogin() {}, async login() {}, async register() {}, async recover() {},
      async reset() {}, async requestVerification() {}, async confirmVerification() {},
      async updateProfile() { return { account, passwordChanged: false }; }, async logout() {},
      ...overrides.auth,
    },
    groups: {
      async list() { return emptyPage; }, async create() { throw unavailable(); }, async find() { throw unavailable(); },
      async members() { return emptyPage; }, async removeMember() {}, ...overrides.groups,
    },
    invitations: {
      async list() { return emptyPage; }, async send() {}, async revoke() {}, async accept() {}, ...overrides.invitations,
    },
    events: {
      async list() { return emptyPage; }, async create() { return event; }, async find() { return event; }, ...overrides.events,
    },
    lifecycle: {
      async state() { throw unavailable(); }, async draw() { throw unavailable(); }, async close() { throw unavailable(); }, ...overrides.lifecycle,
    },
    recipients: { async find() { throw unavailable(); }, ...overrides.recipients },
  };
}
