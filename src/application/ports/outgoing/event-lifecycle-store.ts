import type { EventSnapshot } from '../../../domain/event-lifecycle.ts';
import type { RecipientEnvelope } from '../../../domain/recipient-protection.ts';

export type ProtectedAssignment = Readonly<{ giverId: string; envelope: RecipientEnvelope }>;

export interface EventLifecycleStore {
  snapshot(eventId: string, actorAccountId: string, ownerOnly: boolean): Promise<EventSnapshot | null>;
  publish(snapshot: EventSnapshot, actorAccountId: string, drawId: string,
    assignments: readonly ProtectedAssignment[], nowMs: number, close: boolean, dueAtMs?: number | null): Promise<boolean>;
  close(snapshot: EventSnapshot, actorAccountId: string, nowMs: number, dueAtMs?: number | null): Promise<boolean>;
  pendingRedraws(groupId: string, actorAccountId: string, afterId: string | null): Promise<string[]>;
}
