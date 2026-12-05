import type { SessionTokenSecurity } from '../../../application/ports/outgoing/session-token-security.ts';
import { isSessionToken } from '../../../domain/session.ts';

const encoder = new TextEncoder();

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

export class WebCryptoSessionTokenSecurity implements SessionTokenSecurity {
  create(): string {
    return hex(crypto.getRandomValues(new Uint8Array(32)));
  }

  async hash(token: string): Promise<string> {
    if (!isSessionToken(token)) throw new RangeError('Invalid session token.');
    return sha256(token);
  }

  async csrfToken(token: string): Promise<string> {
    if (!isSessionToken(token)) throw new RangeError('Invalid session token.');
    // Domain separation prevents a stored session hash from being used as a CSRF token.
    return sha256('tocaregalo/csrf/v1:' + token);
  }
}
