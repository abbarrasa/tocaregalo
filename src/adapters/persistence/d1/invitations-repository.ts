import type { InvitationStore, InvitationManagementStore } from '../../../application/ports/outgoing/invitation-store.ts';
import type { InvitationRecord } from '../../../domain/invitations.ts';
import type { MemberInvitationDestinations } from '../../../application/models/invitation-destinations.ts';
import type { PersistenceDatabase } from './d1.ts';

export class InvitationsRepository implements InvitationStore, InvitationManagementStore {
  private readonly db: PersistenceDatabase;
  constructor(db: PersistenceDatabase) { this.db = db; }

  async isOwner(groupId: string, actorAccountId: string): Promise<boolean> {
    return !!await this.db.prepare('SELECT id FROM groups WHERE id = ? AND owner_account_id = ?')
      .bind(groupId, actorAccountId).first();
  }

  async memberInvitationTarget(sourceGroupId: string, actorAccountId: string, memberAccountId: string,
    destinationGroupId: string): Promise<{ email: string } | { kind: 'already-member' } | null> {
    const row = await this.db.prepare(`SELECT a.email,
      EXISTS (SELECT 1 FROM group_members destination_member
        WHERE destination_member.group_id = destination.id AND destination_member.account_id = source_member.account_id) AS alreadyMember
      FROM groups source
      JOIN group_members source_actor ON source_actor.group_id = source.id AND source_actor.account_id = ?
      JOIN group_members source_member ON source_member.group_id = source.id AND source_member.account_id = ?
      JOIN accounts a ON a.id = source_member.account_id
      JOIN groups destination ON destination.id = ? AND destination.owner_account_id = ?
      WHERE source.id = ? AND source_actor.account_id <> source_member.account_id`)
      .bind(actorAccountId, memberAccountId, destinationGroupId, actorAccountId, sourceGroupId)
      .first<{ email: string; alreadyMember: number }>();
    if (!row) return null;
    return row.alreadyMember === 1 ? { kind: 'already-member' } : { email: row.email };
  }

  async issue(groupId: string, actorAccountId: string, email: string, tokenHash: string, createdAtMs: number, expiresAtMs: number) {
    return this.db.prepare(`INSERT INTO group_invitations
      (group_id, email, inviter_account_id, token_hash, created_at_ms, expires_at_ms, consumption_id)
      SELECT id, ?, owner_account_id, ?, ?, ?, NULL FROM groups WHERE id = ? AND owner_account_id = ?
      ON CONFLICT(group_id, email) DO UPDATE SET inviter_account_id = excluded.inviter_account_id,
        token_hash = excluded.token_hash, created_at_ms = excluded.created_at_ms,
        expires_at_ms = excluded.expires_at_ms, consumption_id = NULL
      RETURNING (SELECT name FROM groups WHERE id = group_invitations.group_id) AS groupName`)
      .bind(email, tokenHash, createdAtMs, expiresAtMs, groupId, actorAccountId).first<{ groupName: string }>();
  }

  async issueForMember(sourceGroupId: string, destinationGroupId: string, actorAccountId: string,
    memberAccountId: string, tokenHash: string, createdAtMs: number, expiresAtMs: number): Promise<
      { kind: 'issued'; email: string; groupName: string } | { kind: 'already-member' } | null> {
    const result = await this.db.batch([
      this.db.prepare(`INSERT INTO group_invitations
        (group_id, email, inviter_account_id, token_hash, created_at_ms, expires_at_ms, consumption_id)
        SELECT destination.id, a.email, destination.owner_account_id, ?, ?, ?, NULL
        FROM groups source
        JOIN group_members source_actor ON source_actor.group_id = source.id AND source_actor.account_id = ?
        JOIN group_members source_member ON source_member.group_id = source.id AND source_member.account_id = ?
        JOIN accounts a ON a.id = source_member.account_id
        JOIN groups destination ON destination.id = ? AND destination.owner_account_id = ?
        WHERE source.id = ? AND source_actor.account_id <> source_member.account_id
          AND NOT EXISTS (SELECT 1 FROM group_members destination_member
            WHERE destination_member.group_id = destination.id AND destination_member.account_id = source_member.account_id)
        ON CONFLICT(group_id, email) DO UPDATE SET inviter_account_id = excluded.inviter_account_id,
          token_hash = excluded.token_hash, created_at_ms = excluded.created_at_ms,
          expires_at_ms = excluded.expires_at_ms, consumption_id = NULL
        RETURNING email, (SELECT name FROM groups WHERE id = group_invitations.group_id) AS groupName`)
        .bind(tokenHash, createdAtMs, expiresAtMs, actorAccountId, memberAccountId, destinationGroupId, actorAccountId, sourceGroupId),
      this.db.prepare(`SELECT EXISTS (
        SELECT 1 FROM groups source
        JOIN group_members source_actor ON source_actor.group_id = source.id AND source_actor.account_id = ?
        JOIN group_members source_member ON source_member.group_id = source.id AND source_member.account_id = ?
        JOIN groups destination ON destination.id = ? AND destination.owner_account_id = ?
        WHERE source.id = ? AND source_actor.account_id <> source_member.account_id
          AND EXISTS (SELECT 1 FROM group_members destination_member
            WHERE destination_member.group_id = destination.id AND destination_member.account_id = source_member.account_id)
      ) AS alreadyMember`).bind(actorAccountId, memberAccountId, destinationGroupId, actorAccountId, sourceGroupId),
    ]);
    const issued = result[0].results[0];
    if (typeof issued === 'object' && issued !== null && 'email' in issued && typeof issued.email === 'string'
      && 'groupName' in issued && typeof issued.groupName === 'string') {
      return { kind: 'issued', email: issued.email, groupName: issued.groupName };
    }
    const state = result[1].results[0];
    return typeof state === 'object' && state !== null && 'alreadyMember' in state && state.alreadyMember === 1
      ? { kind: 'already-member' } : null;
  }

  async invalidate(tokenHash: string): Promise<void> {
    // A late failed send cannot delete a newer invitation to the same recipient.
    await this.db.batch([this.db.prepare('DELETE FROM group_invitations WHERE token_hash = ?').bind(tokenHash)]);
  }

  async listMemberDestinations(sourceGroupId: string, actorAccountId: string, memberAccountIds: readonly string[])
    : Promise<readonly MemberInvitationDestinations[] | null> {
    if (memberAccountIds.length < 1 || memberAccountIds.length > 50) return null;
    const requested = memberAccountIds.map(() => '(?)').join(', ');
    const rows = await this.db.prepare(`WITH requested(member_account_id) AS (VALUES ${requested}),
      authorized AS (
        SELECT 1 FROM groups source
        JOIN group_members actor ON actor.group_id = source.id AND actor.account_id = ?
        WHERE source.id = ? AND NOT EXISTS (
          SELECT 1 FROM requested r WHERE NOT EXISTS (
            SELECT 1 FROM group_members target WHERE target.group_id = source.id AND target.account_id = r.member_account_id
          )
        )
      )
      SELECT r.member_account_id AS memberAccountId, destination.id, destination.name
      FROM requested r
      JOIN group_members source_member ON source_member.group_id = ? AND source_member.account_id = r.member_account_id
      JOIN authorized ON 1 = 1
      LEFT JOIN groups destination ON destination.owner_account_id = ? AND r.member_account_id <> ?
        AND NOT EXISTS (SELECT 1 FROM group_members joined
          WHERE joined.group_id = destination.id AND joined.account_id = r.member_account_id)
      ORDER BY r.member_account_id, destination.id`)
      .bind(...memberAccountIds, actorAccountId, sourceGroupId, sourceGroupId, actorAccountId, actorAccountId)
      .all<{ memberAccountId: string; id: string | null; name: string | null }>();
    const returnedMembers = new Set(rows.results.map(row => row.memberAccountId));
    if (memberAccountIds.some(id => !returnedMembers.has(id))) return null;
    const destinations = new Map<string, { id: string; name: string }[]>();
    for (const id of memberAccountIds) destinations.set(id, []);
    for (const row of rows.results) {
      if (row.id !== null && row.name !== null) destinations.get(row.memberAccountId)?.push({ id: row.id, name: row.name });
    }
    return memberAccountIds.map(memberAccountId => ({ memberAccountId, destinations: destinations.get(memberAccountId) ?? [] }));
  }

  async searchAccountEmails(groupId: string, actorAccountId: string, prefix: string, limit: number): Promise<readonly string[] | null> {
    if (!Number.isSafeInteger(limit) || limit !== 8) throw new RangeError('Invalid invitation suggestion limit.');
    const upperBound = emailPrefixUpperBound(prefix);
    const range = upperBound === null ? 'a.email >= ?' : 'a.email >= ? AND a.email < ?';
    const result = await this.db.prepare(`SELECT a.email FROM groups g
      JOIN accounts a ON ${range}
      WHERE g.id = ? AND g.owner_account_id = ? ORDER BY a.email LIMIT ?`)
      .bind(...(upperBound === null ? [prefix, groupId, actorAccountId, limit] : [prefix, upperBound, groupId, actorAccountId, limit]))
      .all<{ email: string }>();
    const owner = await this.isOwner(groupId, actorAccountId);
    return owner ? result.results.map(row => row.email) : null;
  }

  async listForOwner(groupId: string, actorAccountId: string, limit: number, afterEmail: string | null): Promise<InvitationRecord[] | null> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 51) throw new RangeError('Invalid invitation page size.');
    const after = afterEmail === null ? '' : 'AND i.email > ?';
    const statement = this.db.prepare(`SELECT i.email, i.created_at_ms AS createdAtMs,
      i.expires_at_ms AS expiresAtMs, (i.consumption_id IS NOT NULL) AS accepted
      FROM groups g LEFT JOIN group_invitations i ON i.group_id = g.id ${after}
      WHERE g.id = ? AND g.owner_account_id = ? ORDER BY i.email LIMIT ?`);
    const values = afterEmail === null ? [groupId, actorAccountId, limit] : [afterEmail, groupId, actorAccountId, limit];
    const { results } = await statement.bind(...values).all<{
      email: string | null; createdAtMs: number | null; expiresAtMs: number | null; accepted: number;
    }>();
    if (results.length === 0) return null;
    return results.flatMap(row => {
      if (row.email === null) return [];
      if (row.createdAtMs === null || row.expiresAtMs === null) throw new Error('Invalid persisted invitation.');
      return [{ email: row.email, createdAtMs: row.createdAtMs, expiresAtMs: row.expiresAtMs, accepted: row.accepted === 1 }];
    });
  }

  async revokeForOwner(groupId: string, actorAccountId: string, email: string, nowMs: number): Promise<boolean> {
    const result = await this.db.batch([
      this.db.prepare('SELECT id FROM groups WHERE id = ? AND owner_account_id = ?').bind(groupId, actorAccountId),
      this.db.prepare(`DELETE FROM group_invitations WHERE group_id = ? AND email = ?
        AND consumption_id IS NULL AND created_at_ms <= ? AND expires_at_ms > ?
        AND EXISTS (SELECT 1 FROM groups g WHERE g.id = group_invitations.group_id AND g.owner_account_id = ?)`)
        .bind(groupId, email, nowMs, nowMs, actorAccountId),
    ]);
    // The read shares the transaction with the protected delete, including idempotent no-op cases.
    return result[0].results.length === 1;
  }

  async consume(tokenHash: string, actorAccountId: string, nowMs: number, operationId: string): Promise<boolean> {
    const result = await this.db.batch([
      this.db.prepare(`UPDATE group_invitations SET consumption_id = ?
        WHERE token_hash = ? AND consumption_id IS NULL AND created_at_ms <= ? AND expires_at_ms > ?
        AND EXISTS (SELECT 1 FROM accounts a WHERE a.id = ? AND a.email = group_invitations.email)
        AND EXISTS (SELECT 1 FROM groups g WHERE g.id = group_invitations.group_id
          AND g.owner_account_id = group_invitations.inviter_account_id)
        RETURNING group_id`).bind(operationId, tokenHash, nowMs, nowMs, actorAccountId),
      this.db.prepare(`INSERT INTO group_members (group_id, account_id, joined_at_ms)
        SELECT group_id, ?, ? FROM group_invitations WHERE token_hash = ? AND consumption_id = ?
        ON CONFLICT(group_id, account_id) DO NOTHING`).bind(actorAccountId, nowMs, tokenHash, operationId),
    ]);
    return result[0].results.length === 1;
  }
}

function emailPrefixUpperBound(prefix: string): string | null {
  const points = [...prefix];
  for (let index = points.length - 1; index >= 0; index--) {
    const point = points[index].codePointAt(0);
    if (point !== undefined && point < 0x10ffff) {
      return points.slice(0, index).join('') + String.fromCodePoint(point + 1);
    }
  }
  return null;
}
