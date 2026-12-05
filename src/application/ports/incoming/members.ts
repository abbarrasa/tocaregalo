import type { GroupMember, MemberRemovalResult } from '../../../domain/members.ts';
import type { PageInput } from '../../../domain/pagination.ts';

export interface MemberActions {
  list(actorAccountId: string, groupId: string, page: PageInput): Promise<Readonly<{
    members: readonly GroupMember[];
    nextCursor: string | null;
  }> | null>;
  remove(actorAccountId: string, groupId: string, accountId: string): Promise<MemberRemovalResult>;
}
