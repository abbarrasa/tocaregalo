import { equalCsrfTokens } from '../../../domain/session.ts';
import type { SessionActions } from '../../../application/ports/incoming/sessions.ts';

export async function hasValidSessionCsrf(
  request: Request,
  sessionToken: string,
  sessions: Pick<SessionActions, 'csrfToken'>,
): Promise<boolean> {
  return equalCsrfTokens(request.headers.get('X-CSRF-Token') ?? '', await sessions.csrfToken(sessionToken));
}
