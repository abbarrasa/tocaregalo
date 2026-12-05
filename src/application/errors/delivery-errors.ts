export class MailDeliveryError extends Error {
  constructor() {
    super('Mail delivery unavailable.');
    this.name = 'MailDeliveryError';
  }
}
