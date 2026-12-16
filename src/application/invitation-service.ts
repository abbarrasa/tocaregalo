import { invitationLifetimeMs, isInvitationToken } from '../domain/invitations.ts';
import { normalizeEmail } from '../domain/authentication.ts';
import { requireTimestamp } from '../domain/validation.ts';
import type { InvitationStore } from './ports/outgoing/invitation-store.ts';
import type { InvitationSender } from './ports/outgoing/message-senders.ts';
import type { InvitationLimiter } from './ports/outgoing/invitation-limiter.ts';
import type { InvitationTokenSecurity } from './ports/outgoing/invitation-token-security.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { InvitationActions } from './ports/incoming/invitations.ts';
import type { IdGenerator } from './ports/outgoing/id-generator.ts';
import { InvitationDeliveryError } from './errors/invitation-errors.ts';

export { InvitationDeliveryError } from './errors/invitation-errors.ts';
export type { InvitationMessage, InvitationSender } from './ports/outgoing/message-senders.ts';
export type { InvitationStore } from './ports/outgoing/invitation-store.ts';
export type { InvitationLimiter } from './ports/outgoing/invitation-limiter.ts';

export class InvitationService implements InvitationActions {
  private readonly store: InvitationStore;
  private readonly sender: InvitationSender;
  private readonly limiter: InvitationLimiter;
  private readonly tokens: InvitationTokenSecurity;
  private readonly clock: Clock;
  private readonly ids: IdGenerator;
  constructor(store: InvitationStore, sender: InvitationSender, limiter: InvitationLimiter, tokens: InvitationTokenSecurity,
    clock: Clock, ids: IdGenerator) {
    this.store = store; this.sender = sender; this.limiter = limiter; this.tokens = tokens;
    this.clock = clock; this.ids = ids;
  }

  async request(actorAccountId: string, groupId: string, email: string): Promise<'sent' | 'not-found' | 'limited'> {
    const recipient = normalizeEmail(email);
    // Non-owners must not be able to exhaust a group's recipient quota.
    if (!await this.store.isOwner(groupId, actorAccountId)) return 'not-found';
    if (!await this.limiter.allowInvitation(actorAccountId, groupId, recipient)) return 'limited';
    const createdAtMs = this.clock.now();
    const expiresAtMs = createdAtMs + invitationLifetimeMs;
    requireTimestamp(createdAtMs); requireTimestamp(expiresAtMs);
    const token = this.tokens.create();
    const tokenHash = await this.tokens.hash(token);
    // Recheck ownership in the write itself, even after the quota preflight.
    const target = await this.store.issue(groupId, actorAccountId, recipient, tokenHash, createdAtMs, expiresAtMs);
    if (!target) return 'not-found';
    try { await this.sender.send({ email: recipient, groupName: target.groupName, token, expiresAtMs }); }
    catch { await this.store.invalidate(tokenHash); throw new InvitationDeliveryError(); }
    return 'sent';
  }

  async inviteMember(actorAccountId: string, sourceGroupId: string, memberAccountId: string,
    destinationGroupId: string): Promise<'sent' | 'not-found' | 'already-member' | 'limited'> {
    if (actorAccountId === memberAccountId) return 'not-found';
    const target = await this.store.memberInvitationTarget(sourceGroupId, actorAccountId, memberAccountId, destinationGroupId);
    if (!target) return 'not-found';
    if ('kind' in target) return target.kind;
    const email = normalizeEmail(target.email);
    if (!await this.limiter.allowInvitation(actorAccountId, destinationGroupId, email)) return 'limited';
    const createdAtMs = this.clock.now();
    const expiresAtMs = createdAtMs + invitationLifetimeMs;
    requireTimestamp(createdAtMs); requireTimestamp(expiresAtMs);
    const token = this.tokens.create();
    const tokenHash = await this.tokens.hash(token);
    const issued = await this.store.issueForMember(sourceGroupId, destinationGroupId, actorAccountId,
      memberAccountId, tokenHash, createdAtMs, expiresAtMs);
    if (!issued) return 'not-found';
    if (issued.kind === 'already-member') return 'already-member';
    try { await this.sender.send({ email: issued.email, groupName: issued.groupName, token, expiresAtMs }); }
    catch { await this.store.invalidate(tokenHash); throw new InvitationDeliveryError(); }
    return 'sent';
  }

  async accept(actorAccountId: string, token: string): Promise<boolean> {
    if (!isInvitationToken(token)) return false;
    const nowMs = this.clock.now(); requireTimestamp(nowMs);
    return this.store.consume(await this.tokens.hash(token), actorAccountId, nowMs, this.ids.generate());
  }
}
