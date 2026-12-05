import type { D1Database } from '@cloudflare/workers-types';
import { PasswordRecoveryService } from '../application/password-recovery-service.ts';
import { AuthRateLimiter } from '../application/auth-rate-limiter.ts';
import { PasswordRecoveriesRepository } from '../adapters/persistence/d1/password-recoveries-repository.ts';
import { AuthCountersRepository } from '../adapters/persistence/d1/auth-counters-repository.ts';
import { Argon2PasswordHasher } from '../adapters/infrastructure/crypto/argon2-password-hasher.ts';
import { WebCryptoRecoveryTokenSecurity } from '../adapters/infrastructure/crypto/web-crypto-recovery-token-security.ts';
import { RecoveryEmailSender } from '../adapters/infrastructure/mail/recovery-email-sender.ts';
import { WebCryptoAuthRateKeyHasher } from '../adapters/infrastructure/crypto/web-crypto-auth-rate-key-hasher.ts';
import { SystemClock } from '../adapters/infrastructure/runtime/system-clock.ts';
import { UuidGenerator } from '../adapters/infrastructure/runtime/uuid-generator.ts';
import { createMailDelivery, type MailSettings } from './configuration.ts';
import { handlePasswordRecoveryRequest } from '../adapters/http/password-recovery-routes.ts';

export interface PasswordRecoveryHttpSettings extends MailSettings {
  DB: D1Database;
  APP_ORIGIN: string;
  PASSWORD_RECOVERY_TTL_SECONDS: string;
  LOCAL_COUNTRY_PHONE_PREFIX?: string;
}

export function handlePasswordRecoveryHttp(
  request: Request,
  settings: PasswordRecoveryHttpSettings,
  schedule: (work: Promise<void>) => void,
): Promise<Response> {
  const clock = new SystemClock();
  return handlePasswordRecoveryRequest(request, {
    recovery: new PasswordRecoveryService(
      new PasswordRecoveriesRepository(settings.DB),
      new Argon2PasswordHasher(),
      new RecoveryEmailSender(createMailDelivery(settings)),
      new WebCryptoRecoveryTokenSecurity(),
      clock,
      new UuidGenerator(),
    ),
    limiter: new AuthRateLimiter(
      new AuthCountersRepository(settings.DB),
      new WebCryptoAuthRateKeyHasher(),
      clock,
    ),
    applicationOrigin: settings.APP_ORIGIN,
    tokenTtlSeconds: settings.PASSWORD_RECOVERY_TTL_SECONDS,
    clock,
    localCountryPhonePrefix: settings.LOCAL_COUNTRY_PHONE_PREFIX,
    schedule,
  });
}
