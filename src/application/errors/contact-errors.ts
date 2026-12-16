export class ContactDeliveryError extends Error {
  constructor() { super('Contact email delivery failed.'); this.name = 'ContactDeliveryError'; }
}
