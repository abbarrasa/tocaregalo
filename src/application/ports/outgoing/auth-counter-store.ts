export interface AuthCounterStore {
  consume(keyHash: string, windowStartMs: number, limit: number): Promise<boolean>;
}
