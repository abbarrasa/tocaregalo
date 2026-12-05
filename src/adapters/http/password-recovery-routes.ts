import type { PasswordRecoveryActions } from '../../application/ports/incoming/password-recovery.ts';
import type { Clock } from '../../application/ports/outgoing/clock.ts';
import type { AuthenticationRateLimit } from '../../application/ports/incoming/authentication.ts';
import { AuthInputError } from '../../domain/authentication.ts';
import { applicationOrigin, hasTrustedOrigin } from './security/application-origin.ts';
import { AuthBodyError, readAuthObject } from './validation/auth-body.ts';
import { recoveryConfirmationInput, recoveryIdentifierInput } from './validation/password-recovery.ts';
import { noStoreJson as json } from './presenters/json-response.ts';

interface RecoveryDependencies {
  recovery: PasswordRecoveryActions;
  limiter: AuthenticationRateLimit;
  applicationOrigin: string;
  tokenTtlSeconds: string;
  clock: Clock;
  localCountryPhonePrefix?: string;
  schedule: (work: Promise<void>) => void;
}

export async function handlePasswordRecoveryRequest(request: Request, dependencies: RecoveryDependencies): Promise<Response> {
  const path = new URL(request.url).pathname;
  const isRequest = path === '/api/password-recovery/request';
  if (!isRequest && path !== '/api/password-recovery/confirm') return new Response('Not found', { status: 404 });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'POST' });
  const origin = applicationOrigin(dependencies.applicationOrigin);
  if (!origin) return json({ error: 'Recovery unavailable' }, 503);
  if (!hasTrustedOrigin(request, dependencies.applicationOrigin)) return json({ error: 'Forbidden' }, 403);
  try {
    const body = await readAuthObject(request);
    let identifier: string | undefined;
    if (isRequest) {
      identifier = recoveryIdentifierInput(body.identifier, dependencies.localCountryPhonePrefix);
    }
    if (!await dependencies.limiter.allow(isRequest ? 'recovery-request' : 'recovery-confirm',
      request.headers.get('CF-Connecting-IP') ?? 'unknown', identifier)) {
      return json({ error: 'Too many attempts' }, 429, { 'Retry-After': '900' });
    }
    if (identifier !== undefined) {
      const seconds = Number(dependencies.tokenTtlSeconds);
      if (!Number.isSafeInteger(seconds) || seconds < 1 || !Number.isSafeInteger(dependencies.clock.now() + seconds * 1000)) {
        return json({ error: 'Recovery unavailable' }, 503);
      }
      // No account lookup or provider response is awaited by the public response path.
      // waitUntil is bounded background work, not a durable delivery queue.
      dependencies.schedule(dependencies.recovery.request(identifier, seconds * 1000).catch(() => {
        // Keep failures observable without exposing identifiers, tokens or provider/database details.
        console.error('Password recovery background request failed.');
      }));
      return json({ status: 'recovery_requested' }, 202);
    }
    const input = recoveryConfirmationInput(body);
    if (!input || !await dependencies.recovery.confirm(input.token, input.password)) {
      return json({ error: 'Invalid or expired recovery token' }, 400);
    }
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof AuthInputError) return json({ error: 'Invalid recovery input' }, 400);
    if (error instanceof AuthBodyError) return json({ error: error.message }, error.status);
    throw error;
  }
}
