import type { BrowserNavigation } from '../../application/ports/outgoing/browser-navigation.ts';

export class HashNavigationAdapter implements BrowserNavigation {
  private readonly browserWindow: Window;

  constructor(browserWindow: Window = window) {
    this.browserWindow = browserWindow;
  }

  readHash(): string { return this.browserWindow.location.hash; }

  replaceHash(hash: string): void {
    this.browserWindow.history.replaceState(null, '', hash);
  }

  subscribe(listener: (hash: string) => void): () => void {
    const handle = () => listener(this.readHash());
    this.browserWindow.addEventListener('hashchange', handle);
    return () => this.browserWindow.removeEventListener('hashchange', handle);
  }
}
