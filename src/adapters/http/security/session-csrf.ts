import { equalCsrfTokens, sessionCsrfToken } from '../../../domain/session.ts';

export async function hasValidSessionCsrf(request: Request, sessionToken: string): Promise<boolean> {
  return equalCsrfTokens(request.headers.get('X-CSRF-Token') ?? '', await sessionCsrfToken(sessionToken));
}
