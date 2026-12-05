export interface OAuthStateSecurity {
  create(): string;
  hash(state: string): Promise<string>;
}
