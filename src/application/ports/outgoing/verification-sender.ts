export type VerificationMessage = Readonly<{ email: string; token: string; expiresAtMs: number }>;

export interface VerificationSender {
  send(message: VerificationMessage): Promise<void>;
}
