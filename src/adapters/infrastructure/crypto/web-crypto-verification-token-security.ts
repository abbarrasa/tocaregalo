import { isEmailVerificationToken } from '../../../domain/email-verification.ts';
import type { VerificationTokenSecurity } from '../../../application/ports/outgoing/verification-token-security.ts';

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function createEmailVerificationToken(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashEmailVerificationToken(token: string): Promise<string> {
  if (!isEmailVerificationToken(token)) throw new RangeError('Invalid verification token.');
  const hash = await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode('tocaregalo/email-verification/v1:' + token));
  return hex(new Uint8Array(hash));
}

export class WebCryptoVerificationTokenSecurity implements VerificationTokenSecurity {
  create(): string { return createEmailVerificationToken(); }
  hash(token: string): Promise<string> { return hashEmailVerificationToken(token); }
}
