import { AuthInputError } from '../../domain/authentication.ts';
import { ProfilePasswordError, ProfileConflictError } from '../../application/errors/authentication-errors.ts';
import type { ProfileActions } from '../../application/ports/incoming/authentication.ts';
import type { SessionActions } from '../../application/ports/incoming/sessions.ts';
import { AuthBodyError, readAuthBody } from './validation/auth-body.ts';
import { applicationOrigin, hasTrustedOrigin } from './security/application-origin.ts';
import { hasValidSessionCsrf } from './security/session-csrf.ts';
import { readSessionCookie, expiredSessionCookie } from './session-cookie.ts';
import { noStoreJson as json } from './presenters/json-response.ts';
import { profileBodyInput } from './validation/profile.ts';

export interface ProfileRouteDependencies {
  sessions: SessionActions;
  profiles: ProfileActions;
  applicationOrigin: string;
}

export async function handleProfileRequest(request: Request, dependencies: ProfileRouteDependencies): Promise<Response> {
  if (new URL(request.url).pathname !== '/api/me/profile') return json({ error: 'Not found' }, 404);
  if (request.method !== 'PATCH') return new Response(null, { status: 405, headers: { Allow: 'PATCH', 'Cache-Control': 'no-store' } });
  const origin = applicationOrigin(dependencies.applicationOrigin);
  if (!origin) return json({ error: 'Profile unavailable' }, 503);
  const token = readSessionCookie(request.headers.get('Cookie'));
  const session = await dependencies.sessions.authenticate(token);
  if (!session || !token) return json({ error: 'Unauthorized' }, 401);
  if (!hasTrustedOrigin(request, dependencies.applicationOrigin)
    || !await hasValidSessionCsrf(request, token, dependencies.sessions)) {
    return json({ error: 'Forbidden' }, 403);
  }
  try {
    const input = profileBodyInput(await readAuthBody(request));
    const result = await dependencies.profiles.update(session.accountId, input);
    const headers: Record<string, string> = {};
    if (result.passwordChanged) headers['Set-Cookie'] = expiredSessionCookie();
    return json({ account: result.account, passwordChanged: result.passwordChanged }, 200, headers);
  } catch (error) {
    if (error instanceof AuthInputError) return json({
      error: 'Invalid profile input', code: 'validation_error', fields: error.fields,
    }, 400);
    if (error instanceof AuthBodyError) return json({ error: error.message }, error.status);
    if (error instanceof ProfilePasswordError) return json({
      error: 'Current password is invalid', code: 'current_password_invalid',
      fields: { currentPassword: 'La contraseña actual no es correcta.' },
    }, 400);
    if (error instanceof ProfileConflictError) return json({
      error: 'Profile data conflict', code: 'profile_conflict', fields: error.fields,
    }, 409);
    throw error;
  }
}
