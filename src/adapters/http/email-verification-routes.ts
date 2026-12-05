import type { SessionActions } from '../../application/ports/incoming/sessions.ts';
import type { AuthenticationRateLimit } from '../../application/ports/incoming/authentication.ts';
import { VerificationDeliveryError } from '../../application/errors/verification-errors.ts';
import type { EmailVerificationActions } from '../../application/ports/incoming/email-verification.ts';
import type { Clock } from '../../application/ports/outgoing/clock.ts';
import { AuthInputError } from '../../domain/authentication.ts';
import { applicationOrigin, hasTrustedOrigin } from './security/application-origin.ts';
import { hasValidSessionCsrf } from './security/session-csrf.ts';
import { AuthBodyError, readAuthObject } from './validation/auth-body.ts';
import { readSessionCookie } from './session-cookie.ts';
import { emailVerificationConfirmationToken } from './validation/email-verification.ts';
import { noStoreJson as json } from './presenters/json-response.ts';

interface VerificationRouteDependencies {
  sessions: SessionActions;
  verification: EmailVerificationActions;
  limiter: AuthenticationRateLimit;
  applicationOrigin: string;
  tokenTtlSeconds: string;
  clock: Clock;
}

export async function handleEmailVerificationRequest(request: Request, dependencies: VerificationRouteDependencies): Promise<Response> {
  const path = new URL(request.url).pathname;
  const isRequest = path === '/api/email-verification/request';
  if (!isRequest && path !== '/api/email-verification/confirm') return new Response('Not found', { status: 404 });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'POST' });
  const token = readSessionCookie(request.headers.get('Cookie'));
  const session = isRequest ? await dependencies.sessions.authenticate(token) : null;
  if (isRequest && (!session || !token)) return json({ error: 'Unauthorized' }, 401);
  const origin = applicationOrigin(dependencies.applicationOrigin);
  if (!origin) return json({ error: 'Verification unavailable' }, 503);
  if (!hasTrustedOrigin(request, dependencies.applicationOrigin)) return json({ error: 'Forbidden' }, 403);
  if (isRequest && token && !await hasValidSessionCsrf(request, token, dependencies.sessions)) {
    return json({ error: 'Forbidden' }, 403);
  }
  try {
    const body = await readAuthObject(request);
    const operation = isRequest ? 'verification-request' : 'verification-confirm';
    if (!await dependencies.limiter.allow(operation, request.headers.get('CF-Connecting-IP') ?? 'unknown', session?.accountId)) {
      return json({ error: 'Too many attempts' }, 429, { 'Retry-After': '900' });
    }
    if (isRequest && session) {
      const seconds = Number(dependencies.tokenTtlSeconds);
      if (!Number.isSafeInteger(seconds) || seconds < 1 || !Number.isSafeInteger(seconds * 1000)
        || !Number.isSafeInteger(dependencies.clock.now() + seconds * 1000)) {
        return json({ error: 'Verification unavailable' }, 503);
      }
      const sent = await dependencies.verification.request(session.accountId, seconds * 1000);
      return sent ? json({ status: 'verification_requested' }, 202)
        : new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    }
    const confirmationToken = emailVerificationConfirmationToken(body);
    if (!confirmationToken || !await dependencies.verification.confirm(confirmationToken)) {
      return json({ error: 'Invalid or expired verification token' }, 400);
    }
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof AuthInputError) return json({ error: 'Invalid verification input' }, 400);
    if (error instanceof AuthBodyError) return json({ error: error.message }, error.status);
    if (error instanceof VerificationDeliveryError) return json({ error: 'Verification delivery unavailable' }, 503);
    throw error;
  }
}
