export type GroupMember = Readonly<{
  accountId: string; displayName: string; joinedAtMs: number; isOwner: boolean;
}>;
export type MemberRemovalResult = 'ok' | 'not-found' | 'owner-protected';

export class MemberInputError extends Error {
  constructor() { super('Invalid member input.'); this.name = 'MemberInputError'; }
}
