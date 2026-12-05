import type { GroupMember, MemberRemovalResult } from '../../../domain/members.ts';

export interface MemberStore {
  listForMember(groupId: string, actorAccountId: string, limit: number,
    afterAccountId: string | null): Promise<GroupMember[] | null>;
  removeForOwner(groupId: string, actorAccountId: string, accountId: string,
    nowMs: number): Promise<MemberRemovalResult>;
}
