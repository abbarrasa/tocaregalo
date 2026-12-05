export interface BrowserNavigation {
  readHash(): string;
  replaceHash(hash: string): void;
  subscribe(listener: (hash: string) => void): () => void;
}
