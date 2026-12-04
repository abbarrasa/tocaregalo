import type { SessionActions } from '../../application/ports/incoming/sessions.ts';
import type { CurrentAccountReader } from '../../application/ports/incoming/current-account.ts';
import { sessionCsrfToken } from '../../domain/session.ts';
import { expiredSessionCookie, readSessionCookie } from './session-cookie.ts';
import { applicationOrigin, hasTrustedOrigin } from './security/application-origin.ts';
import { hasValidSessionCsrf } from './security/session-csrf.ts';

interface SessionRouteDependencies {
  sessions: SessionActions;
  accounts: CurrentAccountReader;
  applicationOrigin: string;
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function handleSessionRequest(request: Request, dependencies: SessionRouteDependencies): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (path !== '/api/me' && path !== '/api/logout') return new Response('Not found', { status: 404 });
  const expectedMethod = path === '/api/me' ? 'GET' : 'POST';
  if (request.method !== expectedMethod) {
    return new Response(null, { status: 405, headers: { Allow: expectedMethod, 'Cache-Control': 'no-store' } });
  }
  const token = readSessionCookie(request.headers.get('Cookie'));
  const session = await dependencies.sessions.authenticate(token);
  if (!session || !token) return json({ error: 'Unauthorized' }, 401);

  if (path === '/api/me') {
    const account = await dependencies.accounts.findSelf(session.accountId);
    if (!account) return json({ error: 'Unauthorized' }, 401);
    return json({ account, csrfToken: await sessionCsrfToken(token) });
  }

  // Explicit trusted origin plus a session-bound token: SameSite alone is insufficient.
  const allowedOrigin = applicationOrigin(dependencies.applicationOrigin);
  if (!allowedOrigin) return json({ error: 'Session origin unavailable' }, 503);
  if (!hasTrustedOrigin(request, dependencies.applicationOrigin)
    || !await hasValidSessionCsrf(request, token)) {
    return json({ error: 'Forbidden' }, 403);
  }
  await dependencies.sessions.revoke(token);
  return new Response(null, {
    status: 204,
    headers: { 'Set-Cookie': expiredSessionCookie(), 'Cache-Control': 'no-store' },
  });
}
