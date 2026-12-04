import { CompleteSocialAuthService } from '../../application/complete-social-auth-service.ts';
import { StartSocialAuthService } from '../../application/start-social-auth-service.ts';
import { applicationOrigin } from './security/application-origin.ts';
import { sessionCookie } from './session-cookie.ts';
import { SocialAccountAdoptionError } from '../../application/errors/social-auth-errors.ts';

interface SocialAuthDependencies {
  startSocialAuth: StartSocialAuthService;
  completeSocialAuth: CompleteSocialAuthService;
  applicationOrigin: string;
  sessionTtlSeconds: string;
}

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...headers, 'Cache-Control': 'no-store' } });
}

export const oauthStateCookieName = '__Host-tocaregalo_oauth_state';
const oauthStateCookieAttributes = 'Path=/; Secure; HttpOnly; SameSite=Lax';

export function oauthStateCookie(stateHash: string): string {
  if (!/^[A-Za-z0-9_-]{43,44}$/.test(stateHash)) throw new RangeError('Invalid OAuth state binding.');
  return `${oauthStateCookieName}=${stateHash}; ${oauthStateCookieAttributes}; Max-Age=600`;
}

export function expiredOAuthStateCookie(): string {
  return `${oauthStateCookieName}=; ${oauthStateCookieAttributes}; Max-Age=0`;
}

function readOAuthStateCookie(cookie: string | null): string | null {
  const matches = (cookie ?? '').split(';').map(part => part.trim())
    .filter(part => part.split('=', 1)[0] === oauthStateCookieName);
  if (matches.length !== 1) return null;
  const value = matches[0].slice(oauthStateCookieName.length + 1);
  return /^[A-Za-z0-9_-]{43,44}$/.test(value) ? value : null;
}

export async function handleSocialAuthRequest(request: Request, dependencies: SocialAuthDependencies): Promise<Response> {
  const url = new URL(request.url);
  const origin = applicationOrigin(dependencies.applicationOrigin);
  if (!origin) return json({ error: 'Authentication unavailable' }, 503);
  if (url.pathname === '/api/auth/google/start') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    const started = await dependencies.startSocialAuth.execute();
    if (!started) return json({ error: 'Authentication unavailable' }, 503);
    return new Response(null, {
      status: 302,
      headers: {
        Location: started.authorizationUrl,
        'Set-Cookie': oauthStateCookie(started.stateHash),
        'Cache-Control': 'no-store',
      },
    });
  }
  if (url.pathname === '/api/auth/google/callback') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    if (url.searchParams.has('error')) return new Response(null, {
      status: 302,
      headers: { Location: origin + '/#login', 'Set-Cookie': expiredOAuthStateCookie(), 'Cache-Control': 'no-store' },
    });
    const state = url.searchParams.get('state');
    const code = url.searchParams.get('code');
    if (!state || !code) return json({ error: 'Invalid social authentication request' }, 400,
      { 'Set-Cookie': expiredOAuthStateCookie() });
    const browserBinding = readOAuthStateCookie(request.headers.get('Cookie'));
    let result;
    try {
      result = await dependencies.completeSocialAuth.execute({
        state, browserBinding, code, sessionTtlSeconds: dependencies.sessionTtlSeconds,
      });
    } catch (error) {
      if (error instanceof SocialAccountAdoptionError) return new Response(null, {
        status: 302,
        headers: {
          Location: origin + '/#recover-social',
          'Set-Cookie': expiredOAuthStateCookie(),
          'Cache-Control': 'no-store',
        },
      });
      throw error;
    }
    if (result.kind === 'invalid') return json({ error: 'Invalid social authentication request' }, 400,
      { 'Set-Cookie': expiredOAuthStateCookie() });
    if (result.kind === 'unavailable') {
      return json({ error: 'Authentication unavailable' }, 503,
        { 'Set-Cookie': expiredOAuthStateCookie() });
    }
    if (result.kind === 'provider-error') {
      console.error('Google social token exchange failed', JSON.stringify({ status: result.status, stage: result.stage }));
      return json({ error: 'Social authentication unavailable' }, result.status,
        { 'Set-Cookie': expiredOAuthStateCookie() });
    }
    if (result.kind === 'provider-failure') {
      console.error('Google social token exchange failed', JSON.stringify({ error: 'unexpected' }));
      throw result.cause;
    }
    const headers = new Headers({ Location: origin + '/#groups', 'Cache-Control': 'no-store' });
    headers.append('Set-Cookie', expiredOAuthStateCookie());
    headers.append('Set-Cookie', sessionCookie(result.token, Math.max(1, Math.floor(result.remainingMs / 1000))));
    return new Response(null, { status: 302, headers });
  }
  return json({ error: 'Not found' }, 404);
}
