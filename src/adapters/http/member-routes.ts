import { MemberRedrawPending } from '../../application/errors/member-errors.ts';
import type { MemberActions } from '../../application/ports/incoming/members.ts';
import type { SessionActions } from '../../application/ports/incoming/sessions.ts';
import { MemberInputError } from '../../domain/members.ts';
import { applicationOrigin, hasTrustedOrigin } from './security/application-origin.ts';
import { hasValidSessionCsrf } from './security/session-csrf.ts';
import { readSessionCookie } from './session-cookie.ts';
import { memberPageInput } from './validation/members.ts';
import { decodePathSegment } from './validation/path-segment.ts';
import { noStoreJson as json } from './presenters/json-response.ts';
import { hasDuplicatePaginationParameter } from './validation/query-parameters.ts';

interface MemberDependencies {
  members: MemberActions;
  sessions: SessionActions;
  applicationOrigin: string;
}

function decodedId(value: string): string {
  try {
    const id = decodePathSegment(value);
    if (!id.trim()) throw new MemberInputError();
    return id;
  } catch (error) {
    if (error instanceof URIError) throw new MemberInputError();
    throw error;
  }
}

export async function handleMemberRequest(request: Request, dependencies: MemberDependencies): Promise<Response> {
  const url = new URL(request.url);
  const route = /^\/api\/groups\/([^/]+)\/members(?:\/([^/]+))?$/.exec(url.pathname);
  if (!route) return json({ error: 'Not found' }, 404);
  const method = route[2] === undefined ? 'GET' : 'DELETE';
  if (request.method !== method) return json({ error: 'Method not allowed' }, 405, { Allow: method });
  const token = readSessionCookie(request.headers.get('Cookie'));
  const session = await dependencies.sessions.authenticate(token);
  if (!session || !token) return json({ error: 'Unauthorized' }, 401);
  try {
    const groupId = decodedId(route[1]);
    if (method === 'GET') {
      if (hasDuplicatePaginationParameter(url.searchParams)) throw new MemberInputError();
      const page = memberPageInput(url.searchParams.get('limit'), url.searchParams.get('cursor'));
      const result = await dependencies.members.list(session.accountId, groupId, page);
      return result === null ? json({ error: 'Not found' }, 404) : json(result, 200);
    }
    const origin = applicationOrigin(dependencies.applicationOrigin);
    if (!origin) return json({ error: 'Member removal unavailable' }, 503);
    if (!hasTrustedOrigin(request, dependencies.applicationOrigin)
      || !await hasValidSessionCsrf(request, token, dependencies.sessions)) {
      return json({ error: 'Forbidden' }, 403);
    }
    const result = await dependencies.members.remove(session.accountId, groupId, decodedId(route[2]));
    if (result === 'not-found') return json({ error: 'Not found' }, 404);
    if (result === 'owner-protected') return json({ error: 'The group owner cannot be removed' }, 409);
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof MemberRedrawPending) return json({ error: 'Membership removed; event redraw pending. Retry removal to resume.' }, 503);
    if (error instanceof MemberInputError) return json({ error: 'Invalid member input' }, 400);
    throw error;
  }
}
