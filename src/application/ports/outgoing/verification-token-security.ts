export interface VerificationTokenSecurity {
  create(): string;
  hash(token: string): Promise<string>;
}
