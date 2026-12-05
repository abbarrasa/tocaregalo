import type { D1Database } from '@cloudflare/workers-types';
import { AuthenticationService } from '../application/authentication-service.ts';
import { AuthRateLimiter } from '../application/auth-rate-limiter.ts';
import type { SessionService } from '../application/session-service.ts';
import { AuthCountersRepository } from '../adapters/persistence/d1/auth-counters-repository.ts';
import { CredentialsRepository } from '../adapters/persistence/d1/credentials-repository.ts';
import { Argon2PasswordHasher } from '../adapters/infrastructure/crypto/argon2-password-hasher.ts';
import { WebCryptoAuthRateKeyHasher } from '../adapters/infrastructure/crypto/web-crypto-auth-rate-key-hasher.ts';
import { UuidGenerator } from '../adapters/infrastructure/runtime/uuid-generator.ts';
import { SystemClock } from '../adapters/infrastructure/runtime/system-clock.ts';
import { handleAuthRequest } from '../adapters/http/auth-routes.ts';

export interface AuthenticationHttpSettings {
  DB: D1Database;
  APP_ORIGIN: string;
  SESSION_TTL_SECONDS: string;
  LOCAL_COUNTRY_PHONE_PREFIX?: string;
}

export function handleAuthenticationHttp(
  request: Request,
  settings: AuthenticationHttpSettings,
  sessions: SessionService,
): Promise<Response> {
  const clock = new SystemClock();
  return handleAuthRequest(request, {
    authentication: new AuthenticationService(new CredentialsRepository(settings.DB), new Argon2PasswordHasher(),
      sessions, new UuidGenerator(), clock),
    limiter: new AuthRateLimiter(new AuthCountersRepository(settings.DB), new WebCryptoAuthRateKeyHasher(), clock),
    applicationOrigin: settings.APP_ORIGIN,
    sessionTtlSeconds: settings.SESSION_TTL_SECONDS,
    localCountryPhonePrefix: settings.LOCAL_COUNTRY_PHONE_PREFIX,
    clock,
  });
}
