import type { LifecycleResult } from '../../../domain/event-lifecycle.ts';

export interface EventRedraws {
  redrawAfterRemoval(actorAccountId: string, groupId: string): Promise<void>;
}

export interface ScheduledEventLifecycle {
  closeScheduled(ownerAccountId: string, eventId: string, dueAtMs: number): Promise<LifecycleResult>;
  execute(ownerAccountId: string, eventId: string): Promise<LifecycleResult>;
}
