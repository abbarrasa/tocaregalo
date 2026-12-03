import type { PersistenceDatabase } from './d1.ts';
import { normalizedName, requireId, requireTimestamp } from '../../../domain/validation.ts';
import { GroupAccessError, type Group } from '../../../domain/groups.ts';
import type { EventCursor, GroupEvent } from '../../../domain/events.ts';
import type { GroupStore } from '../../../application/ports/outgoing/group-store.ts';
import type { EventStore } from '../../../application/ports/outgoing/event-store.ts';
export { GroupAccessError, type Group } from '../../../domain/groups.ts';
export type { GroupEvent } from '../../../domain/events.ts';

// All actorAccountId values must come from a verified session.
// Ownership is derived from groups, never accepted as a caller-provided role.
export class GroupsRepository implements GroupStore, EventStore {
  private readonly db: PersistenceDatabase;
  constructor(db: PersistenceDatabase) { this.db = db; }

  async create(actorAccountId: string, group: Omit<Group, 'ownerAccountId'>): Promise<void> {
    requireId(actorAccountId);
    requireId(group.id);
    requireTimestamp(group.createdAtMs);
    await this.db.batch([
      this.db.prepare('INSERT INTO groups (id, name, owner_account_id, created_at_ms) VALUES (?, ?, ?, ?)')
        .bind(group.id, normalizedName(group.name), actorAccountId, group.createdAtMs),
      this.db.prepare('INSERT INTO group_members (group_id, account_id, joined_at_ms) VALUES (?, ?, ?)')
        .bind(group.id, actorAccountId, group.createdAtMs),
    ]);
  }

  async findForAccount(groupId: string, actorAccountId: string): Promise<Group | null> {
    return this.db.prepare(`SELECT g.id, g.name, g.owner_account_id AS ownerAccountId,
      g.created_at_ms AS createdAtMs FROM groups g JOIN group_members m ON m.group_id = g.id
      WHERE g.id = ? AND m.account_id = ?`).bind(groupId, actorAccountId).first<Group>();
  }

  async listForAccount(actorAccountId: string, limit: number, afterId: string | null): Promise<Group[]> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 51) throw new RangeError('Invalid group page size.');
    // Separate first/subsequent page queries keep the membership index range usable.
    const after = afterId === null ? '' : 'AND m.group_id > ?';
    const statement = this.db.prepare(`SELECT g.id, g.name, g.owner_account_id AS ownerAccountId,
      g.created_at_ms AS createdAtMs FROM group_members m JOIN groups g ON g.id = m.group_id
      WHERE m.account_id = ? ${after} ORDER BY m.group_id LIMIT ?`);
    const values = afterId === null ? [actorAccountId, limit] : [actorAccountId, afterId, limit];
    return (await statement.bind(...values).all<Group>()).results;
  }

  // Trusted internal provisioning. Public joins use atomic invitation consumption instead.
  async addMember(groupId: string, actorAccountId: string, accountId: string, joinedAtMs: number): Promise<void> {
    requireId(accountId);
    requireTimestamp(joinedAtMs);
    const added = await this.db.prepare(`INSERT INTO group_members (group_id, account_id, joined_at_ms)
      SELECT id, ?, ? FROM groups WHERE id = ? AND owner_account_id = ?
      RETURNING account_id`).bind(accountId, joinedAtMs, groupId, actorAccountId).first();
    if (!added) throw new GroupAccessError();
  }

  // Idempotent for missing memberships. The owner cannot be removed.
  async removeMember(groupId: string, actorAccountId: string, accountId: string): Promise<boolean> {
    const removed = await this.db.prepare(`DELETE FROM group_members
      WHERE group_id = ? AND account_id = ? AND EXISTS (
        SELECT 1 FROM groups g WHERE g.id = group_members.group_id
        AND g.owner_account_id = ? AND g.owner_account_id <> group_members.account_id
      ) RETURNING account_id`).bind(groupId, accountId, actorAccountId).first();
    return removed !== null;
  }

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
