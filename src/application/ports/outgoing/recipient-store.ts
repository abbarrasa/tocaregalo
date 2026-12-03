import type { RecipientEnvelope } from '../../../domain/recipient-protection.ts';
import type { GroupMember } from '../../../domain/members.ts';

export type RecipientSelection =
  | { kind: 'not-found' | 'pending' }
  | { kind: 'ready'; drawId: string; envelope: RecipientEnvelope };

export type RecipientResult =
  | { kind: 'not-found' | 'pending' }
  | { kind: 'ok'; drawId: string; recipient: Pick<GroupMember, 'accountId' | 'displayName'> };

export interface RecipientStore {
  select(eventId: string, actorAccountId: string): Promise<RecipientSelection>;
  // Recheck membership, participation and the current version after asynchronous decryption.
  resolve(eventId: string, actorAccountId: string, drawId: string, recipientId: string): Promise<RecipientResult>;
}
