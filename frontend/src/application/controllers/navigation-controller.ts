import type { BrowserNavigation } from '../ports/outgoing/browser-navigation.ts';
import { entryHash, entryPage, privateHash, privatePage, type EntryPage, type PrivatePage } from '../models/navigation.ts';

export type NavigationState = Readonly<{
  entryPage: EntryPage;
  privatePage: PrivatePage;
  handledHash: string;
}>;

export type HashChangeResult =
  | { kind: 'ignored'; state: NavigationState }
  | { kind: 'blocked'; state: NavigationState }
  | { kind: 'navigated'; state: NavigationState };

export class NavigationController {
  private readonly browser: BrowserNavigation;
  private current: NavigationState;

  constructor(browser: BrowserNavigation) {
    this.browser = browser;
    const hash = browser.readHash();
    this.current = { entryPage: entryPage(hash), privatePage: privatePage(hash), handledHash: hash };
  }

  get state(): NavigationState { return this.current; }

  subscribe(listener: (hash: string) => void): () => void {
    return this.browser.subscribe(listener);
  }

  handleHashChange(hash: string, busy: boolean, authenticated: boolean): HashChangeResult {
    if (hash === this.current.handledHash) return { kind: 'ignored', state: this.current };
    if (busy) {
      const restore = authenticated ? privateHash(this.current.privatePage) : entryHash(this.current.entryPage);
      this.browser.replaceHash(restore);
      this.current = { ...this.current, handledHash: restore };
      return { kind: 'blocked', state: this.current };
    }
    this.current = { entryPage: entryPage(hash), privatePage: privatePage(hash), handledHash: hash };
    return { kind: 'navigated', state: this.current };
  }

  showLogin(): NavigationState {
    this.current = { entryPage: 'login', privatePage: { kind: 'account' }, handledHash: '#login' };
    this.browser.replaceHash(this.current.handledHash);
    return this.current;
  }

  showGroups(): NavigationState {
    this.current = { ...this.current, privatePage: { kind: 'groups' }, handledHash: '#groups' };
    this.browser.replaceHash(this.current.handledHash);
    return this.current;
  }
}
