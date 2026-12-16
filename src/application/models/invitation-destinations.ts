export type InvitationDestination = Readonly<{ id: string; name: string }>;
export type MemberInvitationDestinations = Readonly<{
  memberAccountId: string;
  destinations: readonly InvitationDestination[];
}>;
