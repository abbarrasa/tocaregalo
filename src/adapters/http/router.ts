export type HttpRoute =
  | 'health'
  | 'contact'
  | 'public-config'
  | 'recipient'
  | 'event-lifecycle'
  | 'members'
  | 'invitations'
  | 'social-auth'
  | 'events'
  | 'groups'
  | 'password-recovery'
  | 'email-verification'
  | 'authentication'
  | 'profile'
  | 'session';

/** Resolve a request to the existing endpoint handler, preserving dispatch precedence. */
export function resolveHttpRoute(request: Request): HttpRoute {
  const { pathname } = new URL(request.url);
  if (request.method === 'GET' && pathname === '/health') return 'health';
  if (pathname === '/api/public-config') return 'public-config';
  if (pathname === '/api/contact') return 'contact';
  if (/^\/api\/events\/[^/]+\/recipient$/.test(pathname)) return 'recipient';
  if (/^\/api\/events\/[^/]+\/(draw|close)$/.test(pathname)) return 'event-lifecycle';
  if (/^\/api\/groups\/[^/]+\/members(?:\/[^/]+)?$/.test(pathname)) return 'members';
  if (/^\/api\/groups\/[^/]+\/(invitation-destinations|invitation-suggestions)$/.test(pathname)) return 'invitations';
  if (/^\/api\/groups\/[^/]+\/invitations$/.test(pathname)
    || pathname === '/api/invitations/accept' || pathname === '/api/invitations/member') return 'invitations';
  if (pathname === '/api/auth/google/start' || pathname === '/api/auth/google/callback') return 'social-auth';
  if (/^\/api\/groups\/[^/]+\/events$/.test(pathname) || pathname.startsWith('/api/events/')) return 'events';
  if (pathname === '/api/groups' || pathname.startsWith('/api/groups/')) return 'groups';
  if (pathname === '/api/password-recovery/request' || pathname === '/api/password-recovery/confirm') return 'password-recovery';
  if (pathname === '/api/email-verification/request' || pathname === '/api/email-verification/confirm') return 'email-verification';
  if (pathname === '/api/register' || pathname === '/api/login') return 'authentication';
  if (pathname === '/api/me/profile') return 'profile';
  return 'session';
}
