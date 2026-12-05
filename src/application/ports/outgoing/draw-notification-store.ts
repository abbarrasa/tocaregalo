import type { NotificationId, NotificationLease } from '../../../domain/draw-notifications.ts';
import type { DrawNotificationMessage } from '../../../domain/draw-notifications.ts';

export interface DrawNotificationStore {
  due(nowMs: number): Promise<NotificationId[]>;
  claim(id: NotificationId, token: string, nowMs: number, expiresAtMs: number): Promise<NotificationLease | null>;
  message(lease: NotificationLease, nowMs: number): Promise<DrawNotificationMessage | null>;
  accept(lease: NotificationLease, nowMs: number): Promise<void>;
  fail(lease: NotificationLease, failedAttempts: number, nextAtMs: number | null, nowMs: number): Promise<void>;
}
