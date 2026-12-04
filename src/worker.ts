import type { D1Database, ExportedHandler } from '@cloudflare/workers-types';
import { SessionService } from './application/session-service.ts';
import { SessionsRepository } from './adapters/persistence/d1/sessions-repository.ts';
import { handleInvitationHttp } from './bootstrap/invitation-http.ts';
import type { RecipientKeySettings } from './adapters/infrastructure/crypto/recipient-key.ts';
import { SystemClock } from './adapters/infrastructure/runtime/system-clock.ts';
import { resolveHttpRoute } from './adapters/http/router.ts';
import type { MailSettings } from './bootstrap/configuration.ts';
import { runScheduledApplication } from './bootstrap/create-scheduled-application.ts';
import { handleAuthenticationHttp } from './bootstrap/authentication-http.ts';
import { handleSessionHttp } from './bootstrap/session-http.ts';
import { handleSocialAuthHttp } from './bootstrap/social-auth-http.ts';
import { handleRecipientHttp } from './bootstrap/recipient-http.ts';
import { handleEventLifecycleHttp, handleMemberHttp } from './bootstrap/event-lifecycle-http.ts';
import { handleEventHttp, handleGroupHttp } from './bootstrap/group-event-http.ts';
import { handleProfileHttp } from './bootstrap/profile-http.ts';
import { handlePasswordRecoveryHttp } from './bootstrap/password-recovery-http.ts';
import { handleEmailVerificationHttp } from './bootstrap/email-verification-http.ts';

export interface Env extends RecipientKeySettings, MailSettings {
  DB: D1Database;
  APP_ORIGIN: string;
  SESSION_TTL_SECONDS: string;
  EMAIL_VERIFICATION_TTL_SECONDS: string;
  PASSWORD_RECOVERY_TTL_SECONDS: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;
  LOCAL_COUNTRY_PHONE_PREFIX?: string;
}

export default {
  async scheduled(_controller, env) {
    await runScheduledApplication(env);
  },
  async fetch(request, env, context) {
    const route = resolveHttpRoute(request);
    if (route === 'health') {
      return Response.json({ status: 'ok' });
    }
    try {
      const sessions = new SessionService(new SessionsRepository(env.DB), new SystemClock());
      if (route === 'recipient') {
        return await handleRecipientHttp(request, env, sessions);
      }
      if (route === 'event-lifecycle') {
        return await handleEventLifecycleHttp(request, env, sessions);
      }
      if (route === 'members') {
        return await handleMemberHttp(request, env, sessions);
      }
      if (route === 'invitations') {
        return await handleInvitationHttp(request, env, sessions);
      }
      if (route === 'social-auth') {
        return await handleSocialAuthHttp(request, env, sessions);
      }
      if (route === 'events') {
        return await handleEventHttp(request, env, sessions);
      }
      if (route === 'groups') {
        return await handleGroupHttp(request, env, sessions);
      }
      if (route === 'password-recovery') {
        return await handlePasswordRecoveryHttp(request, env, work => context.waitUntil(work));
      }
      if (route === 'email-verification') {
        return await handleEmailVerificationHttp(request, env, sessions);
      }
      if (route === 'authentication') {
        return await handleAuthenticationHttp(request, env, sessions);
      }
      if (route === 'profile') {
        return await handleProfileHttp(request, env, sessions);
      }
      return await handleSessionHttp(request, env, sessions);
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
