export type Session = Readonly<{
  tokenHash: string;
  accountId: string;
  createdAtMs: number;
  expiresAtMs: number;
}>;

export type IssuedSession = Readonly<{
  token: string;
  csrfToken: string;
  expiresAtMs: number;
}>;
