export type Group = Readonly<{ id: string; name: string; ownerAccountId: string; createdAtMs: number }>;
export type Member = Readonly<{ accountId: string; displayName: string; joinedAtMs: number; isOwner: boolean }>;
