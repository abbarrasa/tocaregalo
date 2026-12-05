import type { AuthRateKeyHasher } from '../../../application/ports/outgoing/auth-rate-key-hasher.ts';

export async function hashAuthRateKey(key: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tocaregalo/auth-rate/v1:' + key));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

export class WebCryptoAuthRateKeyHasher implements AuthRateKeyHasher {
  hash(key: string): Promise<string> {
    return hashAuthRateKey(key);
  }
}
