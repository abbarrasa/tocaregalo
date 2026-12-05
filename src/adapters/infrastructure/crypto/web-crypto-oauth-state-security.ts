import type { OAuthStateSecurity } from '../../../application/ports/outgoing/oauth-state-security.ts';

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export class WebCryptoOAuthStateSecurity implements OAuthStateSecurity {
  create(): string {
    return base64Url(crypto.getRandomValues(new Uint8Array(32)));
  }

  async hash(state: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(state));
    return base64Url(new Uint8Array(digest));
  }
}
