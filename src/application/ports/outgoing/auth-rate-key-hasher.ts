export interface AuthRateKeyHasher {
  hash(key: string): Promise<string>;
}
