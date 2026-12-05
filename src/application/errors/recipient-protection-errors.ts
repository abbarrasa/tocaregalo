export class RecipientKeyUnavailable extends Error {
  constructor() {
    super('Recipient key unavailable.');
    this.name = 'RecipientKeyUnavailable';
  }
}
