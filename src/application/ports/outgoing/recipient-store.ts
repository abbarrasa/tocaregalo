import type { RecipientEnvelope } from '../../models/protected-assignment.ts';
import type { RecipientResult } from '../../models/recipient.ts';

export type RecipientSelection =
  | { kind: 'not-found' | 'pending' }
  | { kind: 'ready'; drawId: string; envelope: RecipientEnvelope };

export type { RecipientResult } from '../../models/recipient.ts';

export interface RecipientStore {
  select(eventId: string, actorAccountId: string): Promise<RecipientSelection>;
  // Recheck membership, participation and the current version after asynchronous decryption.
  resolve(eventId: string, actorAccountId: string, drawId: string, recipientId: string): Promise<RecipientResult>;
}
