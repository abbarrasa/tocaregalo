// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NavigationController } from '../src/application/controllers/navigation-controller.ts';
import type { BrowserNavigation } from '../src/application/ports/outgoing/browser-navigation.ts';

class TestBrowserNavigation implements BrowserNavigation {
  hash: string;
  readonly replacements: string[] = [];
  constructor(hash: string) { this.hash = hash; }
  readHash(): string { return this.hash; }
  replaceHash(hash: string): void { this.hash = hash; this.replacements.push(hash); }
  subscribe(): () => void { return () => {}; }
}

describe('framework-independent NavigationController', () => {
  it('initializes entry and private routes from the current hash', () => {
    const entry = new NavigationController(new TestBrowserNavigation('#recover-social'));
    const privatePage = new NavigationController(new TestBrowserNavigation('#groups/g%20%2F%3F/events'));

    expect(entry.state.entryPage).toBe('recover-social');
    expect(privatePage.state.privatePage).toEqual({ kind: 'events', groupId: 'g /?' });
  });

  it('accepts a changed route once and ignores a repeated queued hashchange', () => {
    const controller = new NavigationController(new TestBrowserNavigation('#groups'));

    expect(controller.handleHashChange('#events/event-1', false, true)).toMatchObject({
      kind: 'navigated', state: { privatePage: { kind: 'event', id: 'event-1' } },
    });
    expect(controller.handleHashChange('#events/event-1', false, true)).toMatchObject({ kind: 'ignored' });
  });

  it('restores the authenticated private route while a mutation is busy', () => {
    const browser = new TestBrowserNavigation('#events/event-1');
    const controller = new NavigationController(browser);

    const result = controller.handleHashChange('#account', true, true);

    expect(result.kind).toBe('blocked');
    expect(browser.replacements).toEqual(['#events/event-1']);
    expect(result.state.privatePage).toEqual({ kind: 'event', id: 'event-1' });
  });

  it('restores the current entry route while an unauthenticated operation is busy', () => {
    const browser = new TestBrowserNavigation('#recover-social');
    const controller = new NavigationController(browser);

    const result = controller.handleHashChange('#register', true, false);

    expect(result.kind).toBe('blocked');
    expect(browser.replacements).toEqual(['#recover-social']);
    expect(result.state.entryPage).toBe('recover-social');
  });

  it('keeps malformed private routes on the groups fallback', () => {
    const controller = new NavigationController(new TestBrowserNavigation('#groups/%ZZ/events'));
    expect(controller.state.privatePage).toEqual({ kind: 'groups' });
  });

  it('replaces navigation for login and invitation acceptance transitions', () => {
    const browser = new TestBrowserNavigation('#events/event-1');
    const controller = new NavigationController(browser);

    expect(controller.showLogin()).toMatchObject({ entryPage: 'login', privatePage: { kind: 'account' }, handledHash: '#login' });
    expect(controller.showGroups()).toMatchObject({ privatePage: { kind: 'groups' }, handledHash: '#groups' });
    expect(browser.replacements).toEqual(['#login', '#groups']);
  });
});
