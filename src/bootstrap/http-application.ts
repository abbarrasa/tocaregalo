import { SessionService } from '../application/session-service.ts';
import { SessionsRepository } from '../adapters/persistence/d1/sessions-repository.ts';
import { resolveHttpRoute } from '../adapters/http/router.ts';
import { SystemClock } from '../adapters/infrastructure/runtime/system-clock.ts';
import { WebCryptoSessionTokenSecurity } from '../adapters/infrastructure/crypto/web-crypto-session-token-security.ts';
import { handleAuthenticationHttp } from './authentication-http.ts';
import { handleSessionHttp } from './session-http.ts';
import { handleSocialAuthHttp } from './social-auth-http.ts';
import { handleRecipientHttp } from './recipient-http.ts';
import { handleEventLifecycleHttp, handleMemberHttp } from './event-lifecycle-http.ts';
import { handleEventHttp, handleGroupHttp } from './group-event-http.ts';
import { handleInvitationHttp } from './invitation-http.ts';
import { handleProfileHttp } from './profile-http.ts';
import { handlePasswordRecoveryHttp } from './password-recovery-http.ts';
import { handleEmailVerificationHttp } from './email-verification-http.ts';
import { handleContactHttp } from './contact-http.ts';
import type { Env } from './environment.ts';

export async function handleHttpApplication(
  request: Request,
  env: Env,
  context: ExecutionContext,
): Promise<Response> {
  const route = resolveHttpRoute(request);
  if (route === 'health') return Response.json({ status: 'ok' });
  if (route === 'public-config') {
    if (request.method !== 'GET') return Response.json({ error: 'Method not allowed' }, {
      status: 405,
      headers: { Allow: 'GET', 'Cache-Control': 'no-store' },
    });
    return Response.json({ localCountryPhonePrefix: env.LOCAL_COUNTRY_PHONE_PREFIX ?? '+34' }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    if (route === 'contact') return await handleContactHttp(request, env);
    const sessions = new SessionService(new SessionsRepository(env.DB), new SystemClock(), new WebCryptoSessionTokenSecurity());
    if (route === 'recipient') return await handleRecipientHttp(request, env, sessions);
    if (route === 'event-lifecycle') return await handleEventLifecycleHttp(request, env, sessions);
    if (route === 'members') return await handleMemberHttp(request, env, sessions);
    if (route === 'invitations') return await handleInvitationHttp(request, env, sessions);
    if (route === 'social-auth') return await handleSocialAuthHttp(request, env, sessions);
    if (route === 'events') return await handleEventHttp(request, env, sessions);
    if (route === 'groups') return await handleGroupHttp(request, env, sessions);
    if (route === 'password-recovery') {
      return await handlePasswordRecoveryHttp(request, env, work => context.waitUntil(work));
    }
    if (route === 'email-verification') return await handleEmailVerificationHttp(request, env, sessions);
    if (route === 'authentication') return await handleAuthenticationHttp(request, env, sessions);
    if (route === 'profile') return await handleProfileHttp(request, env, sessions);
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
}
