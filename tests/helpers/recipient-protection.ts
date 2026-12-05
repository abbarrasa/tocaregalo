import { WebCryptoRecipientProtection } from '../../src/adapters/infrastructure/crypto/web-crypto-recipient-protection.ts';
import type { RecipientDecryptionKey, RecipientKey } from '../../src/adapters/infrastructure/crypto/recipient-key.ts';
import type { Assignment } from '../../src/domain/draw.ts';
import type { RecipientProtection } from '../../src/application/ports/outgoing/recipient-protection.ts';
import type { ProtectedAssignment } from '../../src/application/models/protected-assignment.ts';

export function recipientProtection(
  loadWriteKey: () => Promise<RecipientKey>,
  loadReadKey: (id: string) => Promise<RecipientDecryptionKey>,
): WebCryptoRecipientProtection {
  return new WebCryptoRecipientProtection(loadWriteKey, loadReadKey);
}

export function protectionForKey(key: RecipientKey): WebCryptoRecipientProtection {
  return recipientProtection(async () => key, async id => {
    if (id !== key.id) throw new Error('Recipient key unavailable.');
    return { id, cipher: key.cipher };
  });
}

export const unusedRecipientProtection: RecipientProtection = {
  async encrypt() { throw new Error('Recipient protection was not expected.'); },
  async decrypt() { throw new Error('Recipient protection was not expected.'); },
};

export async function protectAssignments(drawId: string, assignments: readonly Assignment[], key: RecipientKey): Promise<ProtectedAssignment[]> {
  const protection = protectionForKey(key);
  return Promise.all(assignments.map(async assignment => ({
    giverId: assignment.giverId,
    envelope: await protection.encrypt({ drawId, giverId: assignment.giverId }, assignment.recipientId),
  })));
}

export async function protectDraw(draw: {
  id: string; eventId: string; createdAtMs: number; assignments: readonly Assignment[];
}, key: RecipientKey) {
  return {
    id: draw.id,
    eventId: draw.eventId,
    createdAtMs: draw.createdAtMs,
    memberIds: draw.assignments.map(assignment => assignment.giverId),
    assignments: await protectAssignments(draw.id, draw.assignments, key),
  };
}
