export interface OAuthStateStore {
  insert(stateHash: string, provider: 'google', nowMs: number, ttlMs: number): Promise<void>;
  consume(stateHash: string, provider: 'google', nowMs: number): Promise<string | null>;
  find(stateHash: string, provider: 'google', nowMs: number): Promise<boolean>;
}
