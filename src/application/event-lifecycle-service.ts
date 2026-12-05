import { drawRecipients, type RandomIndex } from '../domain/draw.ts';
import { drawState, type EventSnapshot, type EventDrawState, type LifecycleResult } from '../domain/event-lifecycle.ts';
import { requireTimestamp } from '../domain/validation.ts';
import type { EventLifecycleActions, EventRedraws, ScheduledEventLifecycle } from './ports/incoming/events.ts';
import type { EventLifecycleStore, ProtectedAssignment } from './ports/outgoing/event-lifecycle-store.ts';
import type { RecipientProtection } from './ports/outgoing/recipient-protection.ts';
import type { IdGenerator } from './ports/outgoing/id-generator.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import { EventRedrawIncompleteError } from './errors/event-redraw-errors.ts';

export type { ProtectedAssignment } from './ports/outgoing/event-lifecycle-store.ts';
export type { EventLifecycleStore } from './ports/outgoing/event-lifecycle-store.ts';

export class EventLifecycleService implements EventLifecycleActions, EventRedraws, ScheduledEventLifecycle {
  private readonly store: EventLifecycleStore;
  private readonly protection: RecipientProtection;
  private readonly randomIndex: RandomIndex;
  private readonly ids: IdGenerator;
  private readonly clock: Clock;
  constructor(store: EventLifecycleStore, protection: RecipientProtection, randomIndex: RandomIndex, ids: IdGenerator, clock: Clock) {
    this.store = store; this.protection = protection; this.randomIndex = randomIndex; this.ids = ids; this.clock = clock;
  }

  async state(actorAccountId: string, eventId: string): Promise<EventDrawState | null> {
    const snapshot = await this.store.snapshot(eventId, actorAccountId, false);
    return snapshot ? drawState(snapshot) : null;
  }

  async execute(actorAccountId: string, eventId: string, close = false): Promise<LifecycleResult> {
    return this.run(actorAccountId, eventId, close, null);
  }

  // Trusted scheduler entry point; owner identity comes from the D1 job selection,
  // not from an HTTP request or a fabricated user session.
  async closeScheduled(ownerAccountId: string, eventId: string, dueAtMs: number): Promise<LifecycleResult> {
    requireTimestamp(dueAtMs);
    return this.run(ownerAccountId, eventId, true, dueAtMs);
  }

  private async run(actorAccountId: string, eventId: string, close: boolean, dueAtMs: number | null): Promise<LifecycleResult> {
    // Retry a membership race a bounded number of times; never overwrite another committed revision.
    for (let attempt = 0; attempt < 3; attempt++) {
      const snapshot = await this.store.snapshot(eventId, actorAccountId, true);
      if (!snapshot) return { kind: 'not-found' };
      if (snapshot.closedAtMs !== null) return { kind: 'closed' };
      if (snapshot.memberIds.length < 3) return { kind: 'insufficient-members' };
      const nowMs = this.clock.now(); requireTimestamp(nowMs);
      const cutoff = dueAtMs === null ? null : Math.min(nowMs, dueAtMs);
      if (cutoff !== null && (snapshot.closureAtMs === null || snapshot.closureAtMs > cutoff)) return { kind: 'not-due' };
      if (drawState(snapshot).status === 'ready') {
        if (!close) return { kind: 'ok', state: drawState(snapshot) };
        if (await this.store.close(snapshot, actorAccountId, nowMs, cutoff)) {
          return { kind: 'ok', state: { ...drawState(snapshot), status: 'closed', closedAtMs: nowMs } };
        }
        continue;
      }
      const drawId = this.ids.generate();
      const assignments: ProtectedAssignment[] = [];
      // Bound concurrent crypto work without imposing a new product participant limit.
      const permutation = drawRecipients(snapshot.memberIds, this.randomIndex);
      for (let start = 0; start < permutation.length; start += 16) {
        assignments.push(...await Promise.all(permutation.slice(start, start + 16).map(async assignment => ({
          giverId: assignment.giverId,
          envelope: await this.protection.encrypt({ drawId, giverId: assignment.giverId }, assignment.recipientId),
        }))));
      }
      if (await this.store.publish(snapshot, actorAccountId, drawId, assignments, nowMs, close, cutoff)) {
        return { kind: 'ok', state: { eventId, drawId, closedAtMs: close ? nowMs : null, status: close ? 'closed' : 'ready' } };
      }
    }
    return { kind: 'conflict' };
  }

  async redrawAfterRemoval(actorAccountId: string, groupId: string): Promise<void> {
    const ids = await this.store.pendingRedraws(groupId, actorAccountId, null);
    for (const id of ids) {
      const result = await this.execute(actorAccountId, id);
      if (result.kind === 'conflict') throw new EventRedrawIncompleteError('conflict');
    }
    // Bound events processed per invocation, not the number of events in a group.
    // A retry of the idempotent removal resumes flags not cleared by successful publication.
    if (ids.length > 0 && (await this.store.pendingRedraws(groupId, actorAccountId, ids[ids.length - 1])).length > 0) {
      throw new EventRedrawIncompleteError('more-pending');
    }
  }
}
