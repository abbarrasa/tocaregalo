import { isInvitationToken } from '../../../domain/invitations.ts';
import type { InvitationTokenSecurity } from '../../../application/ports/outgoing/invitation-token-security.ts';

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function createInvitationToken(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashInvitationToken(token: string): Promise<string> {
  if (!isInvitationToken(token)) throw new RangeError('Invalid invitation token.');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tocaregalo/group-invitation/v1:' + token));
  return hex(new Uint8Array(hash));
}

export class WebCryptoInvitationTokenSecurity implements InvitationTokenSecurity {
  create(): string {
    return createInvitationToken();
  }

  hash(token: string): Promise<string> {
    return hashInvitationToken(token);
  }
}
