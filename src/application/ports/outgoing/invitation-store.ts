import type { InvitationRecord } from '../../../domain/invitations.ts';
import type { MemberInvitationDestinations } from '../../models/invitation-destinations.ts';

export interface InvitationStore {
  isOwner(groupId: string, actorAccountId: string): Promise<boolean>;
  memberInvitationTarget(sourceGroupId: string, actorAccountId: string, memberAccountId: string,
    destinationGroupId: string): Promise<{ email: string } | { kind: 'already-member' } | null>;
  issue(groupId: string, actorAccountId: string, email: string, tokenHash: string,
    createdAtMs: number, expiresAtMs: number): Promise<{ groupName: string } | null>;
  issueForMember(sourceGroupId: string, destinationGroupId: string, actorAccountId: string,
    memberAccountId: string, tokenHash: string, createdAtMs: number,
    expiresAtMs: number): Promise<{ kind: 'issued'; email: string; groupName: string } | { kind: 'already-member' } | null>;
  invalidate(tokenHash: string): Promise<void>;
  consume(tokenHash: string, actorAccountId: string, nowMs: number, consumptionId: string): Promise<boolean>;
}

export interface InvitationManagementStore {
  isOwner(groupId: string, actorAccountId: string): Promise<boolean>;
  searchAccountEmails(groupId: string, actorAccountId: string, prefix: string, limit: number): Promise<readonly string[] | null>;
  listMemberDestinations(sourceGroupId: string, actorAccountId: string, memberAccountIds: readonly string[]):
    Promise<readonly MemberInvitationDestinations[] | null>;
  listForOwner(groupId: string, actorAccountId: string, limit: number,
    afterEmail: string | null): Promise<InvitationRecord[] | null>;
  revokeForOwner(groupId: string, actorAccountId: string, email: string, nowMs: number): Promise<boolean>;
}
