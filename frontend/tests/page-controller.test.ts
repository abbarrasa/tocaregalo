// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PageController } from '../src/application/controllers/page-controller.ts';
import type { Page } from '../src/application/models/pagination.ts';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const page = (item: string): Page<string> => ({ items: [item], nextCursor: null });

describe('framework-independent PageController', () => {
  it('returns the latest page and fences an older response', async () => {
    const controller = new PageController<string>();
    const first = deferred<Page<string>>();
    const older = controller.load(() => first.promise, null);
    const newer = await controller.load(async () => page('new'), 'next');

    first.resolve(page('old'));
    expect(await older).toEqual({ kind: 'stale' });
    expect(newer).toEqual({ kind: 'loaded', page: page('new') });
  });

  it('does not deliver a stale failure to the active caller', async () => {
    const controller = new PageController<string>();
    const first = deferred<Page<string>>();
    const older = controller.load(() => first.promise, null);
    await controller.load(async () => page('new'), 'next');

    first.reject(new Error('old request failed'));
    expect(await older).toEqual({ kind: 'stale' });
  });

  it('invalidation fences an in-flight result after the view clears or unmounts', async () => {
    const controller = new PageController<string>();
    const pending = deferred<Page<string>>();
    const result = controller.load(() => pending.promise, null);
    controller.invalidate();
    pending.resolve(page('obsolete'));

    expect(await result).toEqual({ kind: 'stale' });
  });

  it('returns an active load failure for the presentation adapter to classify', async () => {
    const controller = new PageController<string>();
    const failure = new Error('request failed');

    expect(await controller.load(async () => { throw failure; }, null)).toEqual({ kind: 'failed', error: failure });
  });
});
