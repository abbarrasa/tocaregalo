import type { AssignmentScope, RecipientEnvelope } from '../../../application/models/protected-assignment.ts';
import type { RecipientProtection } from '../../../application/ports/outgoing/recipient-protection.ts';
import type { RecipientDecryptionKey, RecipientKey } from './recipient-key.ts';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
const ivBytes = 12;

function scopeBytes(scope: AssignmentScope, keyId: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(encoder.encode(JSON.stringify(['tocaregalo/recipient/v1', keyId, scope.drawId, scope.giverId])));
}

export async function recipientIndex(key: RecipientKey, drawId: string, recipientId: string): Promise<ArrayBuffer> {
  const input = encoder.encode(JSON.stringify(['tocaregalo/recipient-index/v1', key.id, drawId, recipientId]));
  return crypto.subtle.sign('HMAC', key.index, input);
}

export async function encryptRecipient(key: RecipientKey, scope: AssignmentScope, recipientId: string): Promise<RecipientEnvelope> {
  const iv = crypto.getRandomValues(new Uint8Array(ivBytes));
  const [ciphertext, index] = await Promise.all([
    crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: scopeBytes(scope, key.id) },
      key.cipher, encoder.encode(recipientId)),
    recipientIndex(key, scope.drawId, recipientId),
  ]);
  return { keyId: key.id, iv, ciphertext, recipientIndex: index };
}

export async function decryptRecipient(keys: ReadonlyMap<string, RecipientDecryptionKey>,
  scope: AssignmentScope, envelope: RecipientEnvelope): Promise<string> {
  const key = keys.get(envelope.keyId);
  if (!key || key.id !== envelope.keyId) throw new Error('Recipient key unavailable.');
  if (envelope.iv.byteLength !== ivBytes) throw new Error('Invalid recipient envelope.');
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: envelope.iv,
    additionalData: scopeBytes(scope, key.id) }, key.cipher, envelope.ciphertext);
  return decoder.decode(plaintext);
}

export class WebCryptoRecipientProtection implements RecipientProtection {
  private readonly loadWriteKey: () => Promise<RecipientKey>;
  private readonly loadReadKey: (id: string) => Promise<RecipientDecryptionKey>;
  private writeKeyPromise: Promise<RecipientKey> | undefined;

  constructor(loadWriteKey: () => Promise<RecipientKey>, loadReadKey: (id: string) => Promise<RecipientDecryptionKey>) {
    this.loadWriteKey = loadWriteKey;
    this.loadReadKey = loadReadKey;
  }

  private writeKey(): Promise<RecipientKey> {
    if (!this.writeKeyPromise) {
      this.writeKeyPromise = this.loadWriteKey().catch(error => {
        this.writeKeyPromise = undefined;
        throw error;
      });
    }
    return this.writeKeyPromise;
  }

  async encrypt(scope: AssignmentScope, recipientId: string): Promise<RecipientEnvelope> {
    return encryptRecipient(await this.writeKey(), scope, recipientId);
  }

  async decrypt(scope: AssignmentScope, envelope: RecipientEnvelope): Promise<string> {
    const key = await this.loadReadKey(envelope.keyId);
    return decryptRecipient(new Map([[key.id, key]]), scope, envelope);
  }
}
