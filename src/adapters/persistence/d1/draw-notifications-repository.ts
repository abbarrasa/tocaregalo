import type { DrawNotificationStore } from '../../../application/ports/outgoing/draw-notification-store.ts';
import { notificationBatchSize, type NotificationId, type NotificationLease, type NotificationMessage } from '../../../domain/draw-notifications.ts';
import type { PersistenceDatabase } from './d1.ts';

type DueRow = Readonly<{
  kind: string; eventId: string | null; accountId: string; drawId: string | null;
  groupId: string | null; membershipRevision: number | null;
}>;

function parseDueRow(row: DueRow): NotificationId {
  if (row.kind === 'draw-ready' && row.eventId !== null) {
    return { kind: 'draw-ready', eventId: row.eventId, accountId: row.accountId };
  }
  if (row.kind === 'draw-unavailable' && row.eventId !== null && row.drawId !== null) {
    return { kind: 'draw-unavailable', eventId: row.eventId, accountId: row.accountId, drawId: row.drawId };
  }
  if (row.kind === 'member-removed' && row.groupId !== null && row.membershipRevision !== null) {
    return { kind: 'member-removed', groupId: row.groupId, accountId: row.accountId, membershipRevision: row.membershipRevision };
  }
  throw new Error('Invalid persisted notification candidate.');
}

export class DrawNotificationsRepository implements DrawNotificationStore {
  private readonly db: PersistenceDatabase;
  constructor(db: PersistenceDatabase) { this.db = db; }

  async due(nowMs: number): Promise<NotificationId[]> {
    const rows = await this.db.prepare(`SELECT * FROM (
        SELECT 'draw-ready' AS kind, event_id AS eventId, account_id AS accountId,
          draw_id AS drawId, NULL AS groupId, NULL AS membershipRevision, available_at_ms AS availableAt
        FROM draw_notifications WHERE status IN ('pending', 'sending') AND available_at_ms <= ? AND failed_attempts < 6
        ORDER BY available_at_ms, event_id, account_id LIMIT ${notificationBatchSize}
      )
      UNION ALL SELECT * FROM (
        SELECT 'draw-unavailable' AS kind, event_id AS eventId, account_id AS accountId,
          draw_id AS drawId, NULL AS groupId, NULL AS membershipRevision, available_at_ms AS availableAt
        FROM draw_unavailable_notifications WHERE status IN ('pending', 'sending') AND available_at_ms <= ? AND failed_attempts < 6
        ORDER BY available_at_ms, event_id, account_id, draw_id LIMIT ${notificationBatchSize}
      )
      UNION ALL SELECT * FROM (
        SELECT 'member-removed' AS kind, NULL AS eventId, account_id AS accountId,
          NULL AS drawId, group_id AS groupId, membership_revision AS membershipRevision, available_at_ms AS availableAt
        FROM member_removal_notifications WHERE status IN ('pending', 'sending') AND available_at_ms <= ? AND failed_attempts < 6
        ORDER BY available_at_ms, group_id, account_id, membership_revision LIMIT ${notificationBatchSize}
      )
      ORDER BY availableAt, kind, eventId, groupId, accountId LIMIT ?`)
      .bind(nowMs, nowMs, nowMs, notificationBatchSize).all<DueRow>();
    return rows.results.map(parseDueRow);
  }

  async claim(id: NotificationId, token: string, nowMs: number, expiresAtMs: number): Promise<NotificationLease | null> {
    if (id.kind === 'draw-ready') {
      const row = await this.db.prepare(`UPDATE draw_notifications SET status = 'sending', lease_token = ?, available_at_ms = ?
        WHERE event_id = ? AND account_id = ? AND status IN ('pending', 'sending')
        AND available_at_ms <= ? AND failed_attempts < 6
        AND EXISTS (SELECT 1 FROM events e JOIN groups g ON g.id = e.group_id
          JOIN group_members m ON m.group_id = e.group_id
          WHERE e.id = draw_notifications.event_id AND m.account_id = draw_notifications.account_id
          AND e.current_draw_id = draw_notifications.draw_id
          AND (e.closed_at_ms IS NOT NULL OR e.draw_membership_revision = g.membership_revision))
        RETURNING lease_token AS token, failed_attempts AS failedAttempts`).bind(token, expiresAtMs, id.eventId, id.accountId, nowMs)
        .first<{ token: string; failedAttempts: number }>();
      return row ? { ...id, ...row } : null;
    }
    if (id.kind === 'draw-unavailable') {
      const row = await this.db.prepare(`UPDATE draw_unavailable_notifications SET status = 'sending', lease_token = ?, available_at_ms = ?
        WHERE event_id = ? AND account_id = ? AND draw_id = ? AND status IN ('pending', 'sending')
        AND available_at_ms <= ? AND failed_attempts < 6
        AND EXISTS (SELECT 1 FROM events e JOIN groups g ON g.id = e.group_id
          JOIN group_members m ON m.group_id = e.group_id AND m.account_id = draw_unavailable_notifications.account_id
          WHERE e.id = draw_unavailable_notifications.event_id
          AND (e.current_draw_id <> draw_unavailable_notifications.draw_id OR e.closed_at_ms IS NOT NULL
            OR e.draw_membership_revision <> g.membership_revision))
        RETURNING lease_token AS token, failed_attempts AS failedAttempts`).bind(token, expiresAtMs, id.eventId, id.accountId, id.drawId, nowMs)
        .first<{ token: string; failedAttempts: number }>();
      return row ? { ...id, ...row } : null;
    }
    const row = await this.db.prepare(`UPDATE member_removal_notifications SET status = 'sending', lease_token = ?, available_at_ms = ?
      WHERE group_id = ? AND account_id = ? AND membership_revision = ? AND status IN ('pending', 'sending')
      AND available_at_ms <= ? AND failed_attempts < 6
      RETURNING lease_token AS token, failed_attempts AS failedAttempts`)
      .bind(token, expiresAtMs, id.groupId, id.accountId, id.membershipRevision, nowMs)
      .first<{ token: string; failedAttempts: number }>();
    return row ? { ...id, ...row } : null;
  }

  async message(lease: NotificationLease, nowMs: number): Promise<NotificationMessage | null> {
    if (lease.kind === 'draw-ready') {
      const row = await this.db.prepare(`SELECT n.event_id AS eventId, a.email FROM draw_notifications n
        JOIN events e ON e.id = n.event_id JOIN groups g ON g.id = e.group_id
        JOIN group_members m ON m.group_id = e.group_id AND m.account_id = n.account_id
        JOIN accounts a ON a.id = n.account_id
        WHERE n.event_id = ? AND n.account_id = ? AND n.status = 'sending' AND n.lease_token = ?
        AND n.available_at_ms > ? AND e.current_draw_id = n.draw_id
        AND (e.closed_at_ms IS NOT NULL OR e.draw_membership_revision = g.membership_revision)`)
        .bind(lease.eventId, lease.accountId, lease.token, nowMs).first<{ eventId: string; email: string }>();
      return row ? { kind: 'draw-ready', ...row } : null;
    }
    if (lease.kind === 'draw-unavailable') {
      const row = await this.db.prepare(`SELECT n.event_id AS eventId, a.email FROM draw_unavailable_notifications n
        JOIN events e ON e.id = n.event_id JOIN groups g ON g.id = e.group_id
        JOIN group_members m ON m.group_id = e.group_id AND m.account_id = n.account_id
        JOIN accounts a ON a.id = n.account_id
        WHERE n.event_id = ? AND n.account_id = ? AND n.draw_id = ? AND n.status = 'sending' AND n.lease_token = ?
        AND n.available_at_ms > ?
        AND (e.current_draw_id <> n.draw_id OR e.closed_at_ms IS NOT NULL
          OR e.draw_membership_revision <> g.membership_revision)`)
        .bind(lease.eventId, lease.accountId, lease.drawId, lease.token, nowMs)
        .first<{ eventId: string; email: string }>();
      return row ? { kind: 'draw-unavailable', ...row } : null;
    }
    const row = await this.db.prepare(`SELECT g.name AS groupName, a.email FROM member_removal_notifications n
      JOIN groups g ON g.id = n.group_id JOIN accounts a ON a.id = n.account_id
      WHERE n.group_id = ? AND n.account_id = ? AND n.membership_revision = ?
        AND n.status = 'sending' AND n.lease_token = ? AND n.available_at_ms > ?`)
      .bind(lease.groupId, lease.accountId, lease.membershipRevision, lease.token, nowMs)
      .first<{ groupName: string; email: string }>();
    return row ? { kind: 'member-removed', ...row } : null;
  }

  async accept(lease: NotificationLease, nowMs: number): Promise<void> {
    const table = lease.kind === 'draw-ready' ? 'draw_notifications'
      : lease.kind === 'draw-unavailable' ? 'draw_unavailable_notifications' : 'member_removal_notifications';
    const where = lease.kind === 'draw-ready' ? 'event_id = ? AND account_id = ?'
      : lease.kind === 'draw-unavailable' ? 'event_id = ? AND account_id = ? AND draw_id = ?'
        : 'group_id = ? AND account_id = ? AND membership_revision = ?';
    const values = lease.kind === 'draw-ready' ? [nowMs, lease.eventId, lease.accountId, lease.token]
      : lease.kind === 'draw-unavailable' ? [nowMs, lease.eventId, lease.accountId, lease.drawId, lease.token]
        : [nowMs, lease.groupId, lease.accountId, lease.membershipRevision, lease.token];
    await this.db.prepare(`UPDATE ${table} SET status = 'accepted', lease_token = NULL, accepted_at_ms = ?
      WHERE ${where} AND status = 'sending' AND lease_token = ?`).bind(...values).first();
  }

  async fail(lease: NotificationLease, failedAttempts: number, nextAtMs: number | null, nowMs: number): Promise<void> {
    const table = lease.kind === 'draw-ready' ? 'draw_notifications'
      : lease.kind === 'draw-unavailable' ? 'draw_unavailable_notifications' : 'member_removal_notifications';
    const where = lease.kind === 'draw-ready' ? 'event_id = ? AND account_id = ?'
      : lease.kind === 'draw-unavailable' ? 'event_id = ? AND account_id = ? AND draw_id = ?'
        : 'group_id = ? AND account_id = ? AND membership_revision = ?';
    const values = lease.kind === 'draw-ready' ? [nextAtMs === null ? 'failed' : 'pending', failedAttempts, nextAtMs ?? nowMs, lease.eventId, lease.accountId, lease.token]
      : lease.kind === 'draw-unavailable' ? [nextAtMs === null ? 'failed' : 'pending', failedAttempts, nextAtMs ?? nowMs, lease.eventId, lease.accountId, lease.drawId, lease.token]
        : [nextAtMs === null ? 'failed' : 'pending', failedAttempts, nextAtMs ?? nowMs, lease.groupId, lease.accountId, lease.membershipRevision, lease.token];
    await this.db.prepare(`UPDATE ${table} SET status = ?, lease_token = NULL, failed_attempts = ?, available_at_ms = ?
      WHERE ${where} AND status = 'sending' AND lease_token = ?`).bind(...values).first();
  }
}
