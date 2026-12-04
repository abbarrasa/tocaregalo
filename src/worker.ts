import type { D1Database, ExportedHandler } from '@cloudflare/workers-types';
import { SessionService } from './application/session-service.ts';
import { CurrentAccountService } from './application/current-account-service.ts';
import { AccountsRepository } from './adapters/persistence/d1/accounts-repository.ts';
import { SessionsRepository } from './adapters/persistence/d1/sessions-repository.ts';
import { handleSessionRequest } from './adapters/http/session-routes.ts';
import { AuthenticationService } from './application/authentication-service.ts';
import { AuthRateLimiter } from './application/auth-rate-limiter.ts';
import { CredentialsRepository } from './adapters/persistence/d1/credentials-repository.ts';
import { AuthCountersRepository } from './adapters/persistence/d1/auth-counters-repository.ts';
import { Argon2PasswordHasher } from './adapters/infrastructure/crypto/argon2-password-hasher.ts';
import { WebCryptoVerificationTokenSecurity } from './adapters/infrastructure/crypto/web-crypto-verification-token-security.ts';
import { WebCryptoRecoveryTokenSecurity } from './adapters/infrastructure/crypto/web-crypto-recovery-token-security.ts';
import { WebCryptoOAuthStateSecurity } from './adapters/infrastructure/crypto/web-crypto-oauth-state-security.ts';
import { secureRandomIndex } from './adapters/infrastructure/crypto/secure-random-index.ts';
import { WebCryptoRecipientProtection } from './adapters/infrastructure/crypto/web-crypto-recipient-protection.ts';
import { handleAuthRequest } from './adapters/http/auth-routes.ts';
import { EmailVerificationService } from './application/email-verification-service.ts';
import { EmailVerificationsRepository } from './adapters/persistence/d1/email-verifications-repository.ts';
import { VerificationEmailSender } from './adapters/infrastructure/mail/verification-email-sender.ts';
import { handleEmailVerificationRequest } from './adapters/http/email-verification-routes.ts';
import { PasswordRecoveryService } from './application/password-recovery-service.ts';
import { PasswordRecoveriesRepository } from './adapters/persistence/d1/password-recoveries-repository.ts';
import { RecoveryEmailSender } from './adapters/infrastructure/mail/recovery-email-sender.ts';
import { handlePasswordRecoveryRequest } from './adapters/http/password-recovery-routes.ts';
import { GroupsRepository } from './adapters/persistence/d1/groups-repository.ts';
import { EventsRepository } from './adapters/persistence/d1/events-repository.ts';
import { GroupService } from './application/group-service.ts';
import { handleGroupRequest } from './adapters/http/group-routes.ts';
import { EventService } from './application/event-service.ts';
import { handleEventRequest } from './adapters/http/event-routes.ts';
import { InvitationService } from './application/invitation-service.ts';
import { InvitationsRepository } from './adapters/persistence/d1/invitations-repository.ts';
import { InvitationEmailSender } from './adapters/infrastructure/mail/invitation-email-sender.ts';
import { handleInvitationRequest } from './adapters/http/invitation-routes.ts';
import { InvitationManagementService } from './application/invitation-management-service.ts';
import { MemberService } from './application/member-service.ts';
import { MembersRepository } from './adapters/persistence/d1/members-repository.ts';
import { handleMemberRequest } from './adapters/http/member-routes.ts';
import { EventLifecycleService } from './application/event-lifecycle-service.ts';
import { EventLifecycleRepository } from './adapters/persistence/d1/event-lifecycle-repository.ts';
import { loadRecipientDecryptionKey, loadRecipientKey, type RecipientKeySettings } from './adapters/infrastructure/crypto/recipient-key.ts';
import { handleEventLifecycleRequest } from './adapters/http/event-lifecycle-routes.ts';
import { RecipientService } from './application/recipient-service.ts';
import { RecipientsRepository } from './adapters/persistence/d1/recipients-repository.ts';
import { handleRecipientRequest } from './adapters/http/recipient-routes.ts';
import { ScheduledEventService } from './application/scheduled-event-service.ts';
import { EventProcessingRepository } from './adapters/persistence/d1/event-processing-repository.ts';
import { DrawNotificationService } from './application/draw-notification-service.ts';
import { DrawNotificationsRepository } from './adapters/persistence/d1/draw-notifications-repository.ts';
import { DrawNotificationEmailSender } from './adapters/infrastructure/mail/draw-notification-email-sender.ts';
import { ResendTransport } from './adapters/infrastructure/mail/resend-transport.ts';
import { GoogleSocialAuth } from './adapters/infrastructure/social-auth/google-social-auth.ts';
import { SocialAuthService } from './application/social-auth-service.ts';
import { StartSocialAuthService } from './application/start-social-auth-service.ts';
import { CompleteSocialAuthService } from './application/complete-social-auth-service.ts';
import { SocialAccountsRepository } from './adapters/persistence/d1/social-accounts-repository.ts';
import { OAuthStatesRepository } from './adapters/persistence/d1/oauth-states-repository.ts';
import { handleSocialAuthRequest } from './adapters/http/social-auth-routes.ts';
import { ProfileService } from './application/profile-service.ts';
import { handleProfileRequest } from './adapters/http/profile-routes.ts';
import { WebCryptoInvitationTokenSecurity } from './adapters/infrastructure/crypto/web-crypto-invitation-token-security.ts';
import { UuidGenerator } from './adapters/infrastructure/runtime/uuid-generator.ts';
import { SystemClock } from './adapters/infrastructure/runtime/system-clock.ts';
import { WebCryptoAuthRateKeyHasher } from './adapters/infrastructure/crypto/web-crypto-auth-rate-key-hasher.ts';

export interface Env extends RecipientKeySettings {
  DB: D1Database;
  APP_ORIGIN: string;
  SESSION_TTL_SECONDS: string;
  EMAIL_VERIFICATION_TTL_SECONDS: string;
  PASSWORD_RECOVERY_TTL_SECONDS: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;
  LOCAL_COUNTRY_PHONE_PREFIX?: string;
  APP_ENV?: string;
  RESEND_TEST_MODE?: string | boolean;
  RESEND_TEST_RECIPIENT_EMAIL?: string;
}

function createMailDelivery(env: Env): ResendTransport {
  return new ResendTransport({
    apiKey: env.RESEND_API_KEY,
    fromEmail: env.RESEND_FROM_EMAIL,
    appEnvironment: env.APP_ENV,
    testMode: env.RESEND_TEST_MODE,
    testRecipientEmail: env.RESEND_TEST_RECIPIENT_EMAIL,
  });
}

function createRecipientProtection(env: Env): WebCryptoRecipientProtection {
  return new WebCryptoRecipientProtection(
    () => loadRecipientKey(env),
    id => loadRecipientDecryptionKey(env, id),
  );
}

export default {
  async scheduled(_controller, env) {
    const lifecycle = new EventLifecycleService(new EventLifecycleRepository(env.DB), createRecipientProtection(env), secureRandomIndex, new UuidGenerator(), new SystemClock());
    const report = await new ScheduledEventService(new EventProcessingRepository(env.DB), lifecycle, new SystemClock()).run();
    // Aggregate counts only: never log recipients, tokens, keys or raw database errors.
    console.info('Scheduled event processing', JSON.stringify(report));
    const notifications = await new DrawNotificationService(new DrawNotificationsRepository(env.DB),
      new DrawNotificationEmailSender(createMailDelivery(env)), new UuidGenerator(), new SystemClock()).run();
    console.info('Draw notification processing', JSON.stringify(notifications));
  },
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/health') {
      return Response.json({ status: 'ok' });
    }
    try {
      const sessions = new SessionService(new SessionsRepository(env.DB), new SystemClock());
      if (/^\/api\/events\/[^/]+\/recipient$/.test(url.pathname)) {
        return await handleRecipientRequest(request, { sessions,
          recipients: new RecipientService(new RecipientsRepository(env.DB), createRecipientProtection(env)),
        });
      }
      const lifecycle = new EventLifecycleService(new EventLifecycleRepository(env.DB), createRecipientProtection(env), secureRandomIndex, new UuidGenerator(), new SystemClock());
      if (/^\/api\/events\/[^/]+\/(draw|close)$/.test(url.pathname)) {
        return await handleEventLifecycleRequest(request, { lifecycle, sessions, applicationOrigin: env.APP_ORIGIN });
      }
      if (/^\/api\/groups\/[^/]+\/members(?:\/[^/]+)?$/.test(url.pathname)) {
        return await handleMemberRequest(request, {
          members: new MemberService(new MembersRepository(env.DB), lifecycle, new SystemClock()), sessions, applicationOrigin: env.APP_ORIGIN,
        });
      }
      if (/^\/api\/groups\/[^/]+\/invitations$/.test(url.pathname) || url.pathname === '/api/invitations/accept') {
        return await handleInvitationRequest(request, {
          sessions, applicationOrigin: env.APP_ORIGIN,
          management: new InvitationManagementService(new InvitationsRepository(env.DB), new SystemClock()),
          invitations: new InvitationService(new InvitationsRepository(env.DB),
            new InvitationEmailSender(createMailDelivery(env), env.APP_ORIGIN),
            new AuthRateLimiter(new AuthCountersRepository(env.DB), new WebCryptoAuthRateKeyHasher(), new SystemClock()),
            new WebCryptoInvitationTokenSecurity(), new SystemClock()),
        });
      }
      if (url.pathname === '/api/auth/google/start' || url.pathname === '/api/auth/google/callback') {
        const google = new GoogleSocialAuth({
          GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID,
          GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET,
          GOOGLE_REDIRECT_URI: env.GOOGLE_REDIRECT_URI,
        });
        const oauthStates = new OAuthStatesRepository(env.DB);
        const oauthStateSecurity = new WebCryptoOAuthStateSecurity();
        const socialAuth = new SocialAuthService(new SocialAccountsRepository(env.DB), sessions, new SystemClock());
        return await handleSocialAuthRequest(request, {
          startSocialAuth: new StartSocialAuthService(oauthStates, google, oauthStateSecurity, new SystemClock()),
          completeSocialAuth: new CompleteSocialAuthService(oauthStates, google, oauthStateSecurity, socialAuth, new SystemClock()),
          applicationOrigin: env.APP_ORIGIN,
          sessionTtlSeconds: env.SESSION_TTL_SECONDS,
        });
      }
      if (/^\/api\/groups\/[^/]+\/events$/.test(url.pathname) || url.pathname.startsWith('/api/events/')) {
        return await handleEventRequest(request, {
          events: new EventService(new EventsRepository(env.DB), new UuidGenerator(), new SystemClock()), sessions, applicationOrigin: env.APP_ORIGIN,
        });
      }
      if (url.pathname === '/api/groups' || url.pathname.startsWith('/api/groups/')) {
        return await handleGroupRequest(request, {
          groups: new GroupService(new GroupsRepository(env.DB), new UuidGenerator(), new SystemClock()), sessions, applicationOrigin: env.APP_ORIGIN,
        });
      }
      if (url.pathname === '/api/password-recovery/request' || url.pathname === '/api/password-recovery/confirm') {
        return await handlePasswordRecoveryRequest(request, {
          recovery: new PasswordRecoveryService(new PasswordRecoveriesRepository(env.DB), new Argon2PasswordHasher(),
            new RecoveryEmailSender(createMailDelivery(env)), new WebCryptoRecoveryTokenSecurity(), new SystemClock()),
          limiter: new AuthRateLimiter(new AuthCountersRepository(env.DB), new WebCryptoAuthRateKeyHasher(), new SystemClock()),
          applicationOrigin: env.APP_ORIGIN, tokenTtlSeconds: env.PASSWORD_RECOVERY_TTL_SECONDS,
          localCountryPhonePrefix: env.LOCAL_COUNTRY_PHONE_PREFIX,
          schedule: work => context.waitUntil(work),
        });
      }
      if (url.pathname === '/api/email-verification/request' || url.pathname === '/api/email-verification/confirm') {
        return await handleEmailVerificationRequest(request, {
          sessions,
          verification: new EmailVerificationService(new EmailVerificationsRepository(env.DB),
            new VerificationEmailSender(createMailDelivery(env)), new WebCryptoVerificationTokenSecurity(), new SystemClock()),
          limiter: new AuthRateLimiter(new AuthCountersRepository(env.DB), new WebCryptoAuthRateKeyHasher(), new SystemClock()),
          applicationOrigin: env.APP_ORIGIN,
          tokenTtlSeconds: env.EMAIL_VERIFICATION_TTL_SECONDS,
        });
      }
      if (url.pathname === '/api/register' || url.pathname === '/api/login') {
        return await handleAuthRequest(request, {
          authentication: new AuthenticationService(new CredentialsRepository(env.DB), new Argon2PasswordHasher(),
            sessions, new UuidGenerator(), new SystemClock()),
          limiter: new AuthRateLimiter(new AuthCountersRepository(env.DB), new WebCryptoAuthRateKeyHasher(), new SystemClock()),
          applicationOrigin: env.APP_ORIGIN,
          sessionTtlSeconds: env.SESSION_TTL_SECONDS,
          localCountryPhonePrefix: env.LOCAL_COUNTRY_PHONE_PREFIX,
        });
      }
      if (url.pathname === '/api/me/profile') {
        const accounts = new AccountsRepository(env.DB);
        return await handleProfileRequest(request, {
          sessions,
          profiles: new ProfileService(accounts, new Argon2PasswordHasher(), new SystemClock()),
          applicationOrigin: env.APP_ORIGIN,
        });
      }
      return await handleSessionRequest(request, {
        sessions,
        accounts: new CurrentAccountService(new AccountsRepository(env.DB)),
        applicationOrigin: env.APP_ORIGIN,
      });
    } catch (error) {
      // Fail closed without including database details or credentials in the response.
      console.error('Unhandled Worker request failure', JSON.stringify({
        name: error instanceof Error ? error.name : 'unknown',
      }));
      return Response.json({ error: 'Internal server error' }, {
        status: 500, headers: { 'Cache-Control': 'no-store' },
      });
    }
  },
} satisfies ExportedHandler<Env>;
