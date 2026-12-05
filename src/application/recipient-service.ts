import type { RecipientResult } from './models/recipient.ts';
import type { RecipientStore } from './ports/outgoing/recipient-store.ts';
import type { RecipientProtection } from './ports/outgoing/recipient-protection.ts';
import type { RecipientActions } from './ports/incoming/recipient.ts';
import { InvalidRecipientAssignmentError } from './errors/recipient-errors.ts';

export type { RecipientResult } from './models/recipient.ts';
export type { RecipientSelection, RecipientStore } from './ports/outgoing/recipient-store.ts';

export class RecipientService implements RecipientActions {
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
    if (!recipientId.trim() || recipientId === actorAccountId) throw new InvalidRecipientAssignmentError();
    return this.store.resolve(eventId, actorAccountId, selection.drawId, recipientId);
  }
}
