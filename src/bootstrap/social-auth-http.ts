import type { D1Database } from '@cloudflare/workers-types';
import type { SessionService } from '../application/session-service.ts';
import { SocialAuthService } from '../application/social-auth-service.ts';
import { StartSocialAuthService } from '../application/start-social-auth-service.ts';
import { CompleteSocialAuthService } from '../application/complete-social-auth-service.ts';
import { SocialAccountsRepository } from '../adapters/persistence/d1/social-accounts-repository.ts';
import { OAuthStatesRepository } from '../adapters/persistence/d1/oauth-states-repository.ts';
import { GoogleSocialAuth } from '../adapters/infrastructure/social-auth/google-social-auth.ts';
import { WebCryptoOAuthStateSecurity } from '../adapters/infrastructure/crypto/web-crypto-oauth-state-security.ts';
import { SystemClock } from '../adapters/infrastructure/runtime/system-clock.ts';
import { UuidGenerator } from '../adapters/infrastructure/runtime/uuid-generator.ts';
import { handleSocialAuthRequest } from '../adapters/http/social-auth-routes.ts';

export interface SocialAuthHttpSettings {
  DB: D1Database;
  APP_ORIGIN: string;
  SESSION_TTL_SECONDS: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;
}

export function handleSocialAuthHttp(
  request: Request,
  settings: SocialAuthHttpSettings,
  sessions: SessionService,
): Promise<Response> {
  const clock = new SystemClock();
  const provider = new GoogleSocialAuth({
    GOOGLE_CLIENT_ID: settings.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: settings.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI: settings.GOOGLE_REDIRECT_URI,
  }, clock);
  const states = new OAuthStatesRepository(settings.DB);
  const stateSecurity = new WebCryptoOAuthStateSecurity();
  const socialAuth = new SocialAuthService(new SocialAccountsRepository(settings.DB), sessions, clock, new UuidGenerator());
  return handleSocialAuthRequest(request, {
    startSocialAuth: new StartSocialAuthService(states, provider, stateSecurity, clock),
    completeSocialAuth: new CompleteSocialAuthService(states, provider, stateSecurity, socialAuth, clock),
    applicationOrigin: settings.APP_ORIGIN,
    sessionTtlSeconds: settings.SESSION_TTL_SECONDS,
  });
}
