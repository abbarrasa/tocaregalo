import { eventCursor, requireFutureClosure, type EventCreation, type GroupEvent, type EventCursor, type EventPageInput } from '../domain/events.ts';
import { requireTimestamp } from '../domain/validation.ts';
import type { EventStore } from './ports/outgoing/event-store.ts';
import type { IdGenerator } from './ports/outgoing/id-generator.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { EventActions } from './ports/incoming/group-events.ts';

export type { EventStore } from './ports/outgoing/event-store.ts';

export class EventService implements EventActions {
  private readonly store: EventStore;
  private readonly ids: IdGenerator;
  private readonly clock: Clock;
  constructor(store: EventStore, ids: IdGenerator, clock: Clock) { this.store = store; this.ids = ids; this.clock = clock; }

  async create(actorAccountId: string, groupId: string, input: EventCreation): Promise<GroupEvent> {
    const createdAtMs = this.clock.now();
    requireTimestamp(createdAtMs);
    requireFutureClosure(input.closureAtMs, createdAtMs);
    const event = { id: this.ids.generate(), groupId, closureAtMs: input.closureAtMs, createdAtMs };
    // Repository SQL checks ownership during insertion, without a separate authorization lookup.
    await this.store.createEvent(actorAccountId, event);
    return event;
  }

  async find(actorAccountId: string, eventId: string): Promise<GroupEvent | null> {
    return this.store.findEventForAccount(eventId, actorAccountId);
  }

  async list(actorAccountId: string, groupId: string, page: EventPageInput) {
    const rows = await this.store.listEventsForAccount(groupId, actorAccountId, page.limit + 1, page.cursor);
    if (rows === null) return null;
    const events = rows.slice(0, page.limit);
    return { events, nextCursor: rows.length > page.limit ? eventCursor(events[events.length - 1]) : null };
  }
}
