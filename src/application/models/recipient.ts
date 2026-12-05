import type { GroupMember } from '../../domain/members.ts';

export type RecipientResult =
  | { kind: 'not-found' | 'pending' }
  | { kind: 'ok'; drawId: string; recipient: Pick<GroupMember, 'accountId' | 'displayName'> };
