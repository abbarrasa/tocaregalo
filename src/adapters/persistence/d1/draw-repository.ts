import type { RecipientEnvelope, ProtectedAssignment } from '../../../application/models/protected-assignment.ts';
import type { PersistenceDatabase } from './d1.ts';

type SaveDraw = Readonly<{
  id: string;
  eventId: string;
  createdAtMs: number;
  memberIds: readonly string[];
  assignments: readonly ProtectedAssignment[];
}>;

type EnvelopeRow = { key_id: string; iv: number[]; ciphertext: number[]; recipient_index: number[] };

function decodeEnvelope(row: EnvelopeRow | null): RecipientEnvelope | null {
  if (!row) return null;
  // D1 returns BLOB columns as arrays of bytes.
  return {
    keyId: row.key_id,
    iv: new Uint8Array(row.iv),
    ciphertext: new Uint8Array(row.ciphertext).buffer,
    recipientIndex: new Uint8Array(row.recipient_index).buffer,
  };
}

function validate(draw: SaveDraw): void {
  const members = new Set(draw.memberIds);
  const givers = new Set(draw.assignments.map(a => a.giverId));
  if (!draw.id || !draw.eventId || !Number.isSafeInteger(draw.createdAtMs)
    || members.size < 3 || members.size !== draw.memberIds.length
    || givers.size !== draw.assignments.length || givers.size !== members.size
    || draw.assignments.some(a => !members.has(a.giverId))) {
    throw new RangeError('Invalid draw snapshot.');
  }
}

export class DrawRepository {
  private readonly db: PersistenceDatabase;
  constructor(db: PersistenceDatabase) { this.db = db; }

  async findByEvent(eventId: string): Promise<{ id: string; createdAtMs: number } | null> {
    return this.db.prepare('SELECT id, created_at_ms AS createdAtMs FROM draws WHERE event_id = ? ORDER BY created_at_ms DESC, id DESC LIMIT 1')
      .bind(eventId).first();
  }

  // A duplicate event/draw fails instead of replacing a previously committed draw.
  // Callers retry by reading findByEvent, never by overwriting assignments.
  async save(draw: SaveDraw): Promise<void> {
    validate(draw);
    const statements = [this.db.prepare(
      `INSERT INTO draws (id, event_id, created_at_ms) SELECT ?, ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM draws WHERE event_id = ?)`,
    ).bind(draw.id, draw.eventId, draw.createdAtMs, draw.eventId)];
    for (const memberId of draw.memberIds) {
      statements.push(this.db.prepare(
        'INSERT INTO draw_participants (draw_id, member_id) VALUES (?, ?)',
      ).bind(draw.id, memberId));
    }
    for (const assignment of draw.assignments) {
      statements.push(this.db.prepare(
        'INSERT INTO assignments (draw_id, giver_id, key_id, iv, ciphertext, recipient_index) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(draw.id, assignment.giverId, assignment.envelope.keyId, assignment.envelope.iv,
        assignment.envelope.ciphertext, assignment.envelope.recipientIndex));
    }
    await this.db.batch(statements);
  }

  // Authorization must be performed by the API before calling this method.
  async findRecipient(drawId: string, giverId: string): Promise<RecipientEnvelope | null> {
    const row = await this.db.prepare(
      'SELECT key_id, iv, ciphertext, recipient_index FROM assignments WHERE draw_id = ? AND giver_id = ?',
    ).bind(drawId, giverId).first<EnvelopeRow>();
    return decodeEnvelope(row);
  }

  // Internal membership-scoped historical lookup. Public reads additionally
  // validate lifecycle currency through RecipientsRepository.
  async findRecipientForAccount(drawId: string, actorAccountId: string): Promise<RecipientEnvelope | null> {
    const row = await this.db.prepare(`SELECT a.key_id, a.iv, a.ciphertext, a.recipient_index
      FROM assignments a JOIN draws d ON d.id = a.draw_id
      JOIN events e ON e.id = d.event_id
      JOIN group_members m ON m.group_id = e.group_id AND m.account_id = a.giver_id
      WHERE a.draw_id = ? AND a.giver_id = ?`).bind(drawId, actorAccountId).first<EnvelopeRow>();
    return decodeEnvelope(row);
  }
}
