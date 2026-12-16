export interface InvitationLimiter {
  allowInvitation(ownerId: string, groupId: string, email: string): Promise<boolean>;
  allowInvitationSearch(ownerId: string): Promise<boolean>;
}
