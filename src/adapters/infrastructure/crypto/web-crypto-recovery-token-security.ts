import { isPasswordRecoveryToken } from '../../../domain/password-recovery.ts';
import type { RecoveryTokenSecurity } from '../../../application/ports/outgoing/recovery-token-security.ts';

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function createPasswordRecoveryToken(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashPasswordRecoveryToken(token: string): Promise<string> {
  if (!isPasswordRecoveryToken(token)) throw new RangeError('Invalid recovery token.');
  const hash = await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode('tocaregalo/password-recovery/v1:' + token));
  return hex(new Uint8Array(hash));
}

export class WebCryptoRecoveryTokenSecurity implements RecoveryTokenSecurity {
  create(): string { return createPasswordRecoveryToken(); }
  hash(token: string): Promise<string> { return hashPasswordRecoveryToken(token); }
}
