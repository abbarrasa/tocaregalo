export type IssuedSession = Readonly<{
  token: string;
  csrfToken: string;
  expiresAtMs: number;
}>;

export interface SessionIssuer {
  issueForVerifiedAccount(accountId: string, lifetimeMs: number): Promise<IssuedSession>;
  issueForVerifiedAccount(accountId: string, lifetimeMs: number, passwordHash: string): Promise<IssuedSession | null>;
}
