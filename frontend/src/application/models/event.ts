export type GroupEvent = Readonly<{ id: string; groupId: string; createdAtMs: number; closureAtMs: number | null }>;
export type EventState = Readonly<{ eventId: string; status: 'pending' | 'ready' | 'closed'; drawId: string | null; closedAtMs: number | null }>;
export type OwnRecipient = Readonly<{ drawId: string; recipient: Readonly<{ accountId: string; displayName: string }> }>;
