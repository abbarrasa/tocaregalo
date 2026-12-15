import type { PageInput } from '../../../domain/pagination.ts';
import type { MemberInvitationDestinations } from '../../models/invitation-destinations.ts';

export interface InvitationActions {
  request(actorAccountId: string, groupId: string, email: string): Promise<'sent' | 'not-found' | 'limited'>;
  inviteMember(actorAccountId: string, sourceGroupId: string, memberAccountId: string,
    destinationGroupId: string): Promise<'sent' | 'not-found' | 'already-member' | 'limited'>;
  accept(actorAccountId: string, token: string): Promise<boolean>;
}

export type InvitationSummary = Readonly<{
  email: string;
  createdAtMs: number;
  expiresAtMs: number;
  status: 'accepted' | 'expired' | 'pending';
}>;

export interface InvitationManagementActions {
  searchAccounts(actorAccountId: string, groupId: string, prefix: string): Promise<
    { kind: 'results'; emails: readonly string[] } | { kind: 'not-found' } | { kind: 'limited' }>;
  listMemberDestinations(actorAccountId: string, sourceGroupId: string, memberAccountIds: readonly string[]):
    Promise<readonly MemberInvitationDestinations[] | null>;
  list(actorAccountId: string, groupId: string, page: PageInput): Promise<Readonly<{
    invitations: readonly InvitationSummary[];
    nextCursor: string | null;
  }> | null>;
  revoke(actorAccountId: string, groupId: string, email: string): Promise<boolean>;
}
