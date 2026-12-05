import type { EventCursor, GroupEvent } from '../../../domain/events.ts';

export interface EventStore {
  createEvent(actorAccountId: string, event: GroupEvent): Promise<void>;
  findEventForAccount(eventId: string, actorAccountId: string): Promise<GroupEvent | null>;
  listEventsForAccount(groupId: string, actorAccountId: string, limit: number,
    cursor: EventCursor | null): Promise<GroupEvent[] | null>;
}
