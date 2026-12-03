import type { RecipientResult, RecipientStore } from './ports/outgoing/recipient-store.ts';
import type { RecipientProtection } from './ports/outgoing/recipient-protection.ts';

export type { RecipientResult, RecipientSelection, RecipientStore } from './ports/outgoing/recipient-store.ts';

export class RecipientService {
  private readonly store: RecipientStore;
  private readonly protection: RecipientProtection;
  constructor(store: RecipientStore, protection: RecipientProtection) {
    this.store = store; this.protection = protection;
  }

  async find(actorAccountId: string, eventId: string): Promise<RecipientResult> {
    const selection = await this.store.select(eventId, actorAccountId);
    if (selection.kind !== 'ready') return selection;
    const recipientId = await this.protection.decrypt(
      { drawId: selection.drawId, giverId: actorAccountId }, selection.envelope);
    if (!recipientId.trim() || recipientId === actorAccountId) throw new Error('Invalid recipient assignment.');
    return this.store.resolve(eventId, actorAccountId, selection.drawId, recipientId);
  }
}
