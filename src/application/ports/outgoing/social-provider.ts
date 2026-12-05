import type { SocialIdentity, SocialProviderId } from '../../../domain/social-auth.ts';

export interface SocialProvider {
  readonly id: SocialProviderId;
  configured(): boolean;
  authorizationUrl(state: string): Promise<string>;
  exchange(code: string): Promise<SocialIdentity>;
}
