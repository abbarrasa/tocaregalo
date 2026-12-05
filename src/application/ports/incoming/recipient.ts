import type { RecipientResult } from '../../models/recipient.ts';

export interface RecipientActions {
  find(actorAccountId: string, eventId: string): Promise<RecipientResult>;
}
