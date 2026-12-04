export interface SessionTokenSecurity {
  create(): string;
  hash(token: string): Promise<string>;
  csrfToken(token: string): Promise<string>;
}
