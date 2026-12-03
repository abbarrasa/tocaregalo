export interface RecoverySender {
  send(message: { email: string; token: string; expiresAtMs: number }): Promise<void>;
}
