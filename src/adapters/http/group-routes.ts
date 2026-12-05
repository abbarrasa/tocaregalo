import type { GroupActions } from '../../application/ports/incoming/group-events.ts';
import type { SessionActions } from '../../application/ports/incoming/sessions.ts';
import { GroupInputError } from '../../domain/groups.ts';
import { applicationOrigin, hasTrustedOrigin } from './security/application-origin.ts';
import { hasValidSessionCsrf } from './security/session-csrf.ts';
import { AuthBodyError, readAuthBody } from './validation/auth-body.ts';
import { groupNameInput, groupPageInput } from './validation/groups.ts';
import { decodePathSegment } from './validation/path-segment.ts';
import { readSessionCookie } from './session-cookie.ts';
import { hasDuplicatePaginationParameter } from './validation/query-parameters.ts';
import { noStoreJson as json } from './presenters/json-response.ts';

interface GroupDependencies {
  groups: GroupActions;
  sessions: SessionActions;
  applicationOrigin: string;
}

export async function handleGroupRequest(request: Request, dependencies: GroupDependencies): Promise<Response> {
  const url = new URL(request.url);
  const collection = url.pathname === '/api/groups';
  const match = /^\/api\/groups\/([^/]+)$/.exec(url.pathname);
  if (!collection && !match) return json({ error: 'Not found' }, 404);
  const allowed = collection ? 'GET, POST' : 'GET';
  if (request.method !== 'GET' && !(collection && request.method === 'POST')) {
    return json({ error: 'Method not allowed' }, 405, { Allow: allowed });
  }
  const token = readSessionCookie(request.headers.get('Cookie'));
  const session = await dependencies.sessions.authenticate(token);
  if (!session || !token) return json({ error: 'Unauthorized' }, 401);
  try {
    if (request.method === 'POST') {
      const origin = applicationOrigin(dependencies.applicationOrigin);
      if (!origin) return json({ error: 'Group creation unavailable' }, 503);
      if (!hasTrustedOrigin(request, dependencies.applicationOrigin)
        || !await hasValidSessionCsrf(request, token, dependencies.sessions)) {
        return json({ error: 'Forbidden' }, 403);
      }
      const name = groupNameInput(await readAuthBody(request));
      const group = await dependencies.groups.create(session.accountId, name);
      return json({ group }, 201, { Location: '/api/groups/' + encodeURIComponent(group.id) });
    }
    if (collection) {
      if (hasDuplicatePaginationParameter(url.searchParams)) throw new GroupInputError();
      const page = groupPageInput(url.searchParams.get('limit'), url.searchParams.get('cursor'));
      return json(await dependencies.groups.list(session.accountId, page));
    }
    if (!match) return json({ error: 'Not found' }, 404);
    let groupId: string;
    try { groupId = decodePathSegment(match[1]); }
    catch (error) {
      if (error instanceof URIError) throw new GroupInputError();
      throw error;
    }
    const group = await dependencies.groups.find(session.accountId, groupId);
    return group ? json({ group }) : json({ error: 'Not found' }, 404);
  } catch (error) {
    if (error instanceof GroupInputError) return json({ error: 'Invalid group input' }, 400);
    if (error instanceof AuthBodyError) return json({ error: 'Invalid group request' }, error.status);
    throw error;
  }
}
