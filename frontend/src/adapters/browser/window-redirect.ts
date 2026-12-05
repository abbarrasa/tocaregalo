import type { BrowserRedirect } from '../../application/ports/outgoing/browser-redirect.ts';
export class WindowRedirectAdapter implements BrowserRedirect {
  private readonly browserWindow: Window | undefined;
  constructor(browserWindow?: Window) { this.browserWindow = browserWindow; }
  assign(path: string): void { (this.browserWindow ?? window).location.assign(path); }
}
