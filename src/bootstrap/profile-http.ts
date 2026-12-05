import type { D1Database } from '@cloudflare/workers-types';
import type { SessionService } from '../application/session-service.ts';
import { ProfileService } from '../application/profile-service.ts';
import { AccountsRepository } from '../adapters/persistence/d1/accounts-repository.ts';
import { Argon2PasswordHasher } from '../adapters/infrastructure/crypto/argon2-password-hasher.ts';
import { SystemClock } from '../adapters/infrastructure/runtime/system-clock.ts';
import { handleProfileRequest } from '../adapters/http/profile-routes.ts';

export interface ProfileHttpSettings {
  DB: D1Database;
  APP_ORIGIN: string;
}

export function handleProfileHttp(
  request: Request,
  settings: ProfileHttpSettings,
  sessions: SessionService,
): Promise<Response> {
  return handleProfileRequest(request, {
    sessions,
    profiles: new ProfileService(new AccountsRepository(settings.DB), new Argon2PasswordHasher(), new SystemClock()),
    applicationOrigin: settings.APP_ORIGIN,
  });
}
