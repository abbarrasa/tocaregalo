import type { D1Database } from '@cloudflare/workers-types';
import type { SessionService } from '../application/session-service.ts';
import { AuthRateLimiter } from '../application/auth-rate-limiter.ts';
import { InvitationService } from '../application/invitation-service.ts';
import { InvitationManagementService } from '../application/invitation-management-service.ts';
import { AuthCountersRepository } from '../adapters/persistence/d1/auth-counters-repository.ts';
import { InvitationsRepository } from '../adapters/persistence/d1/invitations-repository.ts';
import { InvitationEmailSender } from '../adapters/infrastructure/mail/invitation-email-sender.ts';
import { WebCryptoAuthRateKeyHasher } from '../adapters/infrastructure/crypto/web-crypto-auth-rate-key-hasher.ts';
import { WebCryptoInvitationTokenSecurity } from '../adapters/infrastructure/crypto/web-crypto-invitation-token-security.ts';
import { SystemClock } from '../adapters/infrastructure/runtime/system-clock.ts';
import { UuidGenerator } from '../adapters/infrastructure/runtime/uuid-generator.ts';
import { createMailDelivery, type MailSettings } from './configuration.ts';
import { handleInvitationRequest } from '../adapters/http/invitation-routes.ts';

export interface InvitationHttpSettings extends MailSettings {
  DB: D1Database;
  APP_ORIGIN: string;
}

export function handleInvitationHttp(
  request: Request,
  settings: InvitationHttpSettings,
  sessions: SessionService,
): Promise<Response> {
  const clock = new SystemClock();
  const invitations = new InvitationsRepository(settings.DB);
  const limiter = new AuthRateLimiter(new AuthCountersRepository(settings.DB), new WebCryptoAuthRateKeyHasher(), clock);
  return handleInvitationRequest(request, {
    sessions,
    applicationOrigin: settings.APP_ORIGIN,
    management: new InvitationManagementService(invitations, clock, limiter),
    invitations: new InvitationService(
      invitations,
      new InvitationEmailSender(createMailDelivery(settings), settings.APP_ORIGIN),
      limiter,
      new WebCryptoInvitationTokenSecurity(),
      clock,
      new UuidGenerator(),
    ),
  });
}
