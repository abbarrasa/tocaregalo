export interface InvitationTokenSecurity {
  create(): string;
  hash(token: string): Promise<string>;
}
