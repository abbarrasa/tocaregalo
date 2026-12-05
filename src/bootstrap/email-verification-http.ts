import type { D1Database } from '@cloudflare/workers-types';
import type { SessionService } from '../application/session-service.ts';
import { AuthRateLimiter } from '../application/auth-rate-limiter.ts';
import { EmailVerificationService } from '../application/email-verification-service.ts';
import { AuthCountersRepository } from '../adapters/persistence/d1/auth-counters-repository.ts';
import { EmailVerificationsRepository } from '../adapters/persistence/d1/email-verifications-repository.ts';
import { WebCryptoVerificationTokenSecurity } from '../adapters/infrastructure/crypto/web-crypto-verification-token-security.ts';
import { WebCryptoAuthRateKeyHasher } from '../adapters/infrastructure/crypto/web-crypto-auth-rate-key-hasher.ts';
import { VerificationEmailSender } from '../adapters/infrastructure/mail/verification-email-sender.ts';
import { SystemClock } from '../adapters/infrastructure/runtime/system-clock.ts';
import { UuidGenerator } from '../adapters/infrastructure/runtime/uuid-generator.ts';
import { createMailDelivery, type MailSettings } from './configuration.ts';
import { handleEmailVerificationRequest } from '../adapters/http/email-verification-routes.ts';

export interface EmailVerificationHttpSettings extends MailSettings {
  DB: D1Database;
  APP_ORIGIN: string;
  EMAIL_VERIFICATION_TTL_SECONDS: string;
}

export function handleEmailVerificationHttp(
  request: Request,
  settings: EmailVerificationHttpSettings,
  sessions: SessionService,
): Promise<Response> {
  const clock = new SystemClock();
  return handleEmailVerificationRequest(request, {
    sessions,
    verification: new EmailVerificationService(
      new EmailVerificationsRepository(settings.DB),
      new VerificationEmailSender(createMailDelivery(settings)),
      new WebCryptoVerificationTokenSecurity(),
      clock,
      new UuidGenerator(),
    ),
    limiter: new AuthRateLimiter(
      new AuthCountersRepository(settings.DB),
      new WebCryptoAuthRateKeyHasher(),
      clock,
    ),
    applicationOrigin: settings.APP_ORIGIN,
    tokenTtlSeconds: settings.EMAIL_VERIFICATION_TTL_SECONDS,
    clock,
  });
}
