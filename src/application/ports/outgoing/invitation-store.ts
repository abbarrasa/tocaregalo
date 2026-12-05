import type { InvitationRecord } from '../../../domain/invitations.ts';

export interface InvitationStore {
  isOwner(groupId: string, actorAccountId: string): Promise<boolean>;
  issue(groupId: string, actorAccountId: string, email: string, tokenHash: string,
    createdAtMs: number, expiresAtMs: number): Promise<{ groupName: string } | null>;
  invalidate(tokenHash: string): Promise<void>;
  consume(tokenHash: string, actorAccountId: string, nowMs: number, consumptionId: string): Promise<boolean>;
}

export interface InvitationManagementStore {
  listForOwner(groupId: string, actorAccountId: string, limit: number,
    afterEmail: string | null): Promise<InvitationRecord[] | null>;
  revokeForOwner(groupId: string, actorAccountId: string, email: string, nowMs: number): Promise<boolean>;
}
