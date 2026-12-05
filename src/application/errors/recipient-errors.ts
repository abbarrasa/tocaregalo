export class InvalidRecipientAssignmentError extends Error {
  constructor() {
    super('Decrypted recipient assignment is invalid.');
    this.name = 'InvalidRecipientAssignmentError';
  }
}
