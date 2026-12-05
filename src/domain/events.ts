export type GroupEvent = Readonly<{
  id: string; groupId: string; closureAtMs: number | null; createdAtMs: number;
}>;

export type EventCreation = Readonly<{ closureAtMs: number | null }>;

export class EventInputError extends Error {
  constructor() { super('Invalid event input.'); this.name = 'EventInputError'; }
}

export type EventCursor = Readonly<{ createdAtMs: number; id: string }>;
export type EventPageInput = Readonly<{ limit: number; cursor: EventCursor | null }>;

export function eventCursor(event: EventCursor): string {
  return JSON.stringify([1, event.createdAtMs, event.id]);
}

export function requireFutureClosure(closureAtMs: number | null, createdAtMs: number): void {
  if (closureAtMs !== null && (!Number.isSafeInteger(closureAtMs) || closureAtMs <= createdAtMs)) {
    throw new EventInputError();
  }
}
