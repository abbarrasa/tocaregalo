export interface RecoverySender {
  send(message: { email: string; token: string; expiresAtMs: number }): Promise<void>;
}

export type InvitationMessage = Readonly<{
  email: string;
  groupName: string;
  token: string;
  expiresAtMs: number;
}>;

export interface InvitationSender {
  send(message: InvitationMessage): Promise<void>;
}

export type { DrawNotificationMessage } from '../../../domain/draw-notifications.ts';

export interface DrawNotificationSender {
  send(message: import('../../../domain/draw-notifications.ts').DrawNotificationMessage): Promise<void>;
}
