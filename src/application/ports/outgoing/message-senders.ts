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
