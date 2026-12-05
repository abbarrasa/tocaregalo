export type AssignmentScope = Readonly<{ drawId: string; giverId: string }>;

export type RecipientEnvelope = Readonly<{
  keyId: string;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
  recipientIndex: ArrayBuffer;
}>;

export type ProtectedAssignment = Readonly<{ giverId: string; envelope: RecipientEnvelope }>;
