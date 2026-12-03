import type { AssignmentScope, RecipientEnvelope } from '../../models/protected-assignment.ts';

export interface RecipientProtection {
  encrypt(scope: AssignmentScope, recipientId: string): Promise<RecipientEnvelope>;
  decrypt(scope: AssignmentScope, envelope: RecipientEnvelope): Promise<string>;
}
