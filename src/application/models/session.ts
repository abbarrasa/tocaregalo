export type Session = Readonly<{
  tokenHash: string;
  accountId: string;
  createdAtMs: number;
  expiresAtMs: number;
}>;
