export class SocialAccountAdoptionError extends Error {
  constructor() {
    super('Account ownership must be recovered before linking.');
    this.name = 'SocialAccountAdoptionError';
  }
}
