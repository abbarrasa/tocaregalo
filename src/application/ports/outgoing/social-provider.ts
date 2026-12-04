import type { SocialIdentity } from '../../../domain/social-auth.ts';

export interface SocialProvider {
  configured(): boolean;
  authorizationUrl(state: string): Promise<string>;
  exchange(code: string): Promise<SocialIdentity>;
}
