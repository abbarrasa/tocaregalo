import type { EventProcessingJob, EventProcessingKind } from '../../../domain/event-processing.ts';

export interface EventProcessingStore {
  due(kind: EventProcessingKind, nowMs: number): Promise<EventProcessingJob[]>;
  defer(job: EventProcessingJob, retryStage: number, nextAttemptAtMs: number): Promise<void>;
  complete(job: EventProcessingJob): Promise<void>;
}
