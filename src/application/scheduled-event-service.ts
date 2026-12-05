import { eventProcessingRetry, type EventProcessingJob, type EventProcessingKind } from '../domain/event-processing.ts';
import type { LifecycleResult } from '../domain/event-lifecycle.ts';
import { requireTimestamp } from '../domain/validation.ts';
import type { EventProcessingStore } from './ports/outgoing/event-processing-store.ts';
import type { ScheduledEventLifecycle } from './ports/incoming/events.ts';
import type { Clock } from './ports/outgoing/clock.ts';

export type { EventProcessingStore } from './ports/outgoing/event-processing-store.ts';
export type { ScheduledEventLifecycle } from './ports/incoming/events.ts';

export class ScheduledEventService {
  private readonly store: EventProcessingStore;
  private readonly lifecycle: ScheduledEventLifecycle;
  private readonly clock: Clock;
  constructor(store: EventProcessingStore, lifecycle: ScheduledEventLifecycle, clock: Clock) {
    this.store = store; this.lifecycle = lifecycle; this.clock = clock;
  }

  async run() {
    const cutoff = this.clock.now(); requireTimestamp(cutoff);
    const report = { closed: 0, redrawn: 0, deferred: 0, failed: 0 };
    for (const kind of ['close', 'redraw'] as const) {
      const jobs = await this.store.due(kind, cutoff);
      for (const job of jobs) {
        let result: LifecycleResult;
        try {
          result = kind === 'close'
            ? await this.lifecycle.closeScheduled(job.ownerAccountId, job.eventId, cutoff)
            : await this.lifecycle.execute(job.ownerAccountId, job.eventId);
          if (result.kind === 'ok') await this.store.complete(job);
        } catch {
          const retry = eventProcessingRetry(job.retryStage, this.clock.now());
          await this.store.defer(job, retry.retryStage, retry.nextAttemptAtMs);
          report.failed++; continue;
        }
        if (result.kind === 'conflict') {
          const retry = eventProcessingRetry(job.retryStage, this.clock.now());
          await this.store.defer(job, retry.retryStage, retry.nextAttemptAtMs);
          report.deferred++;
        } else if (result.kind === 'ok') {
          if (kind === 'close') report.closed++; else report.redrawn++;
        } else {
          // Membership may shrink or a manual close may win after candidate selection.
          // Pending work remains durable, and ineligible jobs are filtered next time.
          report.deferred++;
        }
      }
    }
    return report;
  }
}
