export type SocialProvider = 'google';

export type SocialIdentity = Readonly<{
  provider: SocialProvider;
  subject: string;
  email: string;
  displayName: string;
  emailVerified: true;
}>;

export class SocialAuthError extends Error {
  readonly status: number;
  readonly stage: 'invalid' | 'provider' | 'jwks' | 'configuration';
  constructor(status = 401, stage: 'invalid' | 'provider' | 'jwks' | 'configuration' = 'invalid') {
    super(status === 503 ? 'Social authentication unavailable.' : 'Social authentication failed.');
    this.status = status;
    this.stage = stage;
  }
}
