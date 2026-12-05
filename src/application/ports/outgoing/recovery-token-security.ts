export interface RecoveryTokenSecurity {
  create(): string;
  hash(token: string): Promise<string>;
}
