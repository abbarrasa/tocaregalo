export class InvitationDeliveryError extends Error {
  constructor() {
    super('Invitation delivery unavailable.');
    this.name = 'InvitationDeliveryError';
  }
}
