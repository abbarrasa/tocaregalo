import type { EventDrawState, LifecycleResult } from '../../../domain/event-lifecycle.ts';

export interface EventLifecycleActions {
  state(actorAccountId: string, eventId: string): Promise<EventDrawState | null>;
  execute(actorAccountId: string, eventId: string, close?: boolean): Promise<LifecycleResult>;
}

export interface EventRedraws {
  redrawAfterRemoval(actorAccountId: string, groupId: string): Promise<void>;
}

export interface ScheduledEventLifecycle {
  closeScheduled(ownerAccountId: string, eventId: string, dueAtMs: number): Promise<LifecycleResult>;
  execute(ownerAccountId: string, eventId: string): Promise<LifecycleResult>;
}
