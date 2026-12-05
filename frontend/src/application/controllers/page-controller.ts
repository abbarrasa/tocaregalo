import type { Page } from '../models/pagination.ts';

export type PageLoadResult<T> =
  | { kind: 'loaded'; page: Page<T> }
  | { kind: 'failed'; error: unknown }
  | { kind: 'stale' };

// Coordinates one bounded page and fences results from superseded requests.
export class PageController<T> {
  private generation = 0;

  invalidate(): void {
    this.generation++;
  }

  async load(loadPage: (cursor: string | null) => Promise<Page<T>>, cursor: string | null): Promise<PageLoadResult<T>> {
    const request = ++this.generation;
    try {
      const page = await loadPage(cursor);
      return request === this.generation ? { kind: 'loaded', page } : { kind: 'stale' };
    } catch (error) {
      return request === this.generation ? { kind: 'failed', error } : { kind: 'stale' };
    }
  }
}
