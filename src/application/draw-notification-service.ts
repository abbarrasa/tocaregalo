import { notificationLeaseMs, notificationRetryBaseMs } from '../domain/draw-notifications.ts';
import { nextDeliveryAt } from '../domain/timing.ts';
import { requireTimestamp } from '../domain/validation.ts';
import type { DrawNotificationMessage } from '../domain/draw-notifications.ts';
import type { DrawNotificationStore } from './ports/outgoing/draw-notification-store.ts';
import type { DrawNotificationSender } from './ports/outgoing/message-senders.ts';
import type { IdGenerator } from './ports/outgoing/id-generator.ts';
import type { Clock } from './ports/outgoing/clock.ts';

export type { DrawNotificationStore } from './ports/outgoing/draw-notification-store.ts';
export type { DrawNotificationSender } from './ports/outgoing/message-senders.ts';

export class DrawNotificationService {
  private readonly store: DrawNotificationStore;
  private readonly sender: DrawNotificationSender;
  private readonly ids: IdGenerator;
  private readonly clock: Clock;
  constructor(store: DrawNotificationStore, sender: DrawNotificationSender, ids: IdGenerator, clock: Clock) {
    this.store = store; this.sender = sender; this.ids = ids; this.clock = clock;
  }

  async run() {
    const nowMs = this.clock.now(); requireTimestamp(nowMs);
    const ids = await this.store.due(nowMs);
    const report = { accepted: 0, failed: 0, skipped: 0 };
    for (const id of ids) {
      const claimedAt = this.clock.now(); requireTimestamp(claimedAt);
      const expiresAt = claimedAt + notificationLeaseMs; requireTimestamp(expiresAt);
      // Claim immediately before each send, not the whole batch in advance.
      const lease = await this.store.claim(id, this.ids.generate(), claimedAt, expiresAt);
      if (!lease) { report.skipped++; continue; }
      const message = await this.store.message(lease, this.clock.now());
      if (!message) { report.skipped++; continue; }
      try { await this.sender.send(message); }
      catch {
        const failedAt = this.clock.now();
        const attempts = lease.failedAttempts + 1;
        await this.store.fail(lease, attempts, nextDeliveryAt(attempts, failedAt, notificationRetryBaseMs), failedAt);
        report.failed++; continue;
      }
      // An acknowledgement failure must propagate, never be recorded as a failed send.
      // The expired lease can later be recovered, with the documented duplicate risk.
      await this.store.accept(lease, this.clock.now()); report.accepted++;
    }
    return report;
  }
}
