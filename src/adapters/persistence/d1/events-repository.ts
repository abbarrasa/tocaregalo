import type { PersistenceDatabase } from './d1.ts';
import { requireId, requireTimestamp } from '../../../domain/validation.ts';
import { GroupAccessError } from '../../../domain/groups.ts';
import type { EventCursor, GroupEvent } from '../../../domain/events.ts';
import type { EventStore } from '../../../application/ports/outgoing/event-store.ts';

export class EventsRepository implements EventStore {
  private readonly db: PersistenceDatabase;
  constructor(db: PersistenceDatabase) { this.db = db; }

  async createEvent(actorAccountId: string, event: GroupEvent): Promise<void> {
    requireId(event.id);
    requireTimestamp(event.createdAtMs);
    if (event.closureAtMs !== null) requireTimestamp(event.closureAtMs);
    const created = await this.db.prepare(`INSERT INTO events (id, group_id, closure_at_ms, created_at_ms)
      SELECT ?, id, ?, ? FROM groups WHERE id = ? AND owner_account_id = ?
      RETURNING id`).bind(event.id, event.closureAtMs, event.createdAtMs, event.groupId, actorAccountId).first();
    if (!created) throw new GroupAccessError();
  }

  async findEventForAccount(eventId: string, actorAccountId: string): Promise<GroupEvent | null> {
    return this.db.prepare(`SELECT e.id, e.group_id AS groupId, e.closure_at_ms AS closureAtMs,
      e.created_at_ms AS createdAtMs FROM events e JOIN group_members m ON m.group_id = e.group_id
      WHERE e.id = ? AND m.account_id = ?`).bind(eventId, actorAccountId).first<GroupEvent>();
  }

  async listEventsForAccount(groupId: string, actorAccountId: string, limit: number, cursor: EventCursor | null): Promise<GroupEvent[] | null> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 51) throw new RangeError('Invalid event page size.');
    // An authorized empty page yields a single null event; no membership yields no rows.
    // Put the cursor in ON so an exhausted page still preserves the authorization row.
    const after = cursor === null ? '' : 'AND (e.created_at_ms, e.id) < (?, ?)';
    const statement = this.db.prepare(`SELECT e.id, e.group_id AS groupId, e.closure_at_ms AS closureAtMs,
      e.created_at_ms AS createdAtMs FROM group_members m LEFT JOIN events e
      ON e.group_id = m.group_id ${after}
      WHERE m.group_id = ? AND m.account_id = ? ORDER BY e.created_at_ms DESC, e.id DESC LIMIT ?`);
    const values = cursor === null ? [groupId, actorAccountId, limit]
      : [cursor.createdAtMs, cursor.id, groupId, actorAccountId, limit];
    const { results } = await statement.bind(...values).all<{ [K in keyof GroupEvent]: GroupEvent[K] | null }>();
    if (results.length === 0) return null;
    return results.flatMap(row => {
      if (row.id === null) return [];
      if (row.groupId === null || row.createdAtMs === null) throw new Error('Invalid persisted event.');
      return [{ id: row.id, groupId: row.groupId, closureAtMs: row.closureAtMs, createdAtMs: row.createdAtMs }];
    });
  }
}
