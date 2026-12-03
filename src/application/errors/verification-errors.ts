export class VerificationDeliveryError extends Error {
  constructor() {
    super('Verification delivery unavailable.');
    this.name = 'VerificationDeliveryError';
  }
}
