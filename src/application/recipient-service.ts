import { decryptRecipient, type RecipientDecryptionKey, type RecipientEnvelope } from '../domain/recipient-protection.ts';
import type { RecipientResult, RecipientStore } from './ports/outgoing/recipient-store.ts';

export type { RecipientResult, RecipientSelection, RecipientStore } from './ports/outgoing/recipient-store.ts';

export class RecipientService {
  private readonly store: RecipientStore;
  private readonly key: (id: string) => Promise<RecipientDecryptionKey>;
  constructor(store: RecipientStore, key: (id: string) => Promise<RecipientDecryptionKey>) {
    this.store = store; this.key = key;
  }

  async find(actorAccountId: string, eventId: string): Promise<RecipientResult> {
    const selection = await this.store.select(eventId, actorAccountId);
    if (selection.kind !== 'ready') return selection;
    const key = await this.key(selection.envelope.keyId);
    const recipientId = await decryptRecipient(new Map([[key.id, key]]),
      { drawId: selection.drawId, giverId: actorAccountId }, selection.envelope);
    if (!recipientId.trim() || recipientId === actorAccountId) throw new Error('Invalid recipient assignment.');
    return this.store.resolve(eventId, actorAccountId, selection.drawId, recipientId);
  }
}
