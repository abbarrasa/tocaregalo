import type { IssuedSession } from './session-issuer.ts';
import type { SocialProviderId } from '../../../domain/social-auth.ts';

export interface SocialIdentityLogin {
  login(provider: SocialProviderId, subject: string, email: string, displayName: string,
    lifetimeMs: number): Promise<IssuedSession>;
}
