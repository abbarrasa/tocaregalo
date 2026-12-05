export class SocialAccountAdoptionError extends Error {
  constructor() {
    super('Account ownership must be recovered before linking.');
    this.name = 'SocialAccountAdoptionError';
  }
}

export type SocialProviderFailureReason = 'invalid' | 'unavailable';

export class SocialProviderError extends Error {
  readonly reason: SocialProviderFailureReason;

  constructor(reason: SocialProviderFailureReason = 'invalid') {
    super(reason === 'unavailable' ? 'Social authentication unavailable.' : 'Social authentication failed.');
    this.name = 'SocialProviderError';
    this.reason = reason;
  }
}
