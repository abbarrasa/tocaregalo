export const notificationBatchSize = 20;
export const notificationLeaseMs = 120_000;
export const notificationRetryBaseMs = 60_000;

export type DrawNotificationId = Readonly<{ kind: 'draw-ready'; eventId: string; accountId: string }>;
export type DrawUnavailableNotificationId = Readonly<{
  kind: 'draw-unavailable'; eventId: string; accountId: string; drawId: string;
}>;
export type MemberRemovalNotificationId = Readonly<{
  kind: 'member-removed'; groupId: string; accountId: string; membershipRevision: number;
}>;
export type NotificationId = DrawNotificationId | DrawUnavailableNotificationId | MemberRemovalNotificationId;
export type NotificationLease = NotificationId & Readonly<{ token: string; failedAttempts: number }>;

export type DrawReadyMessage = Readonly<{ kind: 'draw-ready'; eventId: string; email: string }>;
export type DrawUnavailableMessage = Readonly<{ kind: 'draw-unavailable'; eventId: string; email: string }>;
export type MemberRemovalMessage = Readonly<{ kind: 'member-removed'; groupName: string; email: string }>;
export type NotificationMessage = DrawReadyMessage | DrawUnavailableMessage | MemberRemovalMessage;
