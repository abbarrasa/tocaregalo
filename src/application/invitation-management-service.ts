import { normalizeEmail } from '../domain/authentication.ts';
import { invitationStatus, type InvitationRecord } from '../domain/invitations.ts';
import type { PageInput } from '../domain/pagination.ts';
import { requireTimestamp } from '../domain/validation.ts';
import type { InvitationManagementStore } from './ports/outgoing/invitation-store.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { InvitationManagementActions } from './ports/incoming/invitations.ts';
import type { MemberInvitationDestinations } from './models/invitation-destinations.ts';

export type { InvitationManagementStore } from './ports/outgoing/invitation-store.ts';

export class InvitationManagementService implements InvitationManagementActions {
  private readonly store: InvitationManagementStore;
  private readonly clock: Clock;
  constructor(store: InvitationManagementStore, clock: Clock) { this.store = store; this.clock = clock; }

  async listMemberDestinations(actorAccountId: string, sourceGroupId: string, memberAccountIds: readonly string[])
    : Promise<readonly MemberInvitationDestinations[] | null> {
    if (!actorAccountId.trim() || !sourceGroupId.trim() || memberAccountIds.length < 1 || memberAccountIds.length > 50
      || memberAccountIds.some(id => !id.trim() || id.length > 256)
      || new Set(memberAccountIds).size !== memberAccountIds.length) return null;
    return this.store.listMemberDestinations(sourceGroupId, actorAccountId, memberAccountIds);
  }

  async list(actorAccountId: string, groupId: string, page: PageInput) {
    const nowMs = this.clock.now(); requireTimestamp(nowMs);
    const rows = await this.store.listForOwner(groupId, actorAccountId, page.limit + 1, page.cursor);
    if (rows === null) return null;
    const invitations = rows.slice(0, page.limit).map(row => ({
      email: row.email, createdAtMs: row.createdAtMs, expiresAtMs: row.expiresAtMs,
      status: invitationStatus(row.accepted, row.expiresAtMs, nowMs),
    }));
    return { invitations, nextCursor: rows.length > page.limit ? invitations[invitations.length - 1].email : null };
  }

  async revoke(actorAccountId: string, groupId: string, email: string): Promise<boolean> {
    const nowMs = this.clock.now(); requireTimestamp(nowMs);
    return this.store.revokeForOwner(groupId, actorAccountId, normalizeEmail(email), nowMs);
  }
}
