import type { D1Database } from '@cloudflare/workers-types';
import { AuthRateLimiter } from '../application/auth-rate-limiter.ts';
import { ContactService } from '../application/contact-service.ts';
import { AuthCountersRepository } from '../adapters/persistence/d1/auth-counters-repository.ts';
import { ContactEmailSender } from '../adapters/infrastructure/mail/contact-email-sender.ts';
import { WebCryptoAuthRateKeyHasher } from '../adapters/infrastructure/crypto/web-crypto-auth-rate-key-hasher.ts';
import { SystemClock } from '../adapters/infrastructure/runtime/system-clock.ts';
import { handleContactRequest } from '../adapters/http/contact-routes.ts';
import { createMailDelivery, type MailSettings } from './configuration.ts';

interface ContactHttpSettings extends MailSettings {
  DB: D1Database;
  APP_ORIGIN: string;
}

export function handleContactHttp(request: Request, settings: ContactHttpSettings): Promise<Response> {
  const clock = new SystemClock();
  const limiter = new AuthRateLimiter(new AuthCountersRepository(settings.DB), new WebCryptoAuthRateKeyHasher(), clock);
  return handleContactRequest(request, {
    applicationOrigin: settings.APP_ORIGIN,
    contact: new ContactService(new ContactEmailSender(createMailDelivery(settings)), limiter),
  });
}
