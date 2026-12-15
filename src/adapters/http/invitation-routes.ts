import { InvitationDeliveryError } from '../../application/errors/invitation-errors.ts';
import type { InvitationActions, InvitationManagementActions } from '../../application/ports/incoming/invitations.ts';
import type { SessionActions } from '../../application/ports/incoming/sessions.ts';
import { AuthInputError } from '../../domain/authentication.ts';
import { applicationOrigin, hasTrustedOrigin } from './security/application-origin.ts';
import { hasValidSessionCsrf } from './security/session-csrf.ts';
import { AuthBodyError, readAuthBody } from './validation/auth-body.ts';
import { readSessionCookie } from './session-cookie.ts';
import { invitationAcceptanceToken, invitationEmailInput, invitationPageInput, invitationSearchPrefixInput, memberDestinationIdsInput, memberInvitationInput } from './validation/invitations.ts';
import { decodePathSegment } from './validation/path-segment.ts';
import { hasDuplicatePaginationParameter } from './validation/query-parameters.ts';
import { noStoreJson as json } from './presenters/json-response.ts';

interface InvitationDependencies {
  invitations: InvitationActions;
  management: InvitationManagementActions;
  sessions: SessionActions;
  applicationOrigin: string;
}

export async function handleInvitationRequest(request: Request, dependencies: InvitationDependencies): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const collection = /^\/api\/groups\/([^/]+)\/invitations$/.exec(path);
  const destinations = /^\/api\/groups\/([^/]+)\/invitation-destinations$/.exec(path);
  const suggestions = /^\/api\/groups\/([^/]+)\/invitation-suggestions$/.exec(path);
  const memberInvitation = path === '/api/invitations/member';
  const acceptance = path === '/api/invitations/accept';
  if (!collection && !destinations && !suggestions && !acceptance && !memberInvitation) return json({ error: 'Not found' }, 404);
  const allowed = collection ? 'GET, POST, DELETE' : destinations || suggestions ? 'GET' : 'POST';
  const methodAllowed = destinations || suggestions ? request.method === 'GET'
    : collection ? request.method === 'GET' || request.method === 'POST' || request.method === 'DELETE'
      : request.method === 'POST';
  if (!methodAllowed) {
    return json({ error: 'Method not allowed' }, 405, { Allow: allowed });
  }
  const token = readSessionCookie(request.headers.get('Cookie'));
  const session = await dependencies.sessions.authenticate(token);
  if (!session || !token) return json({ error: 'Unauthorized' }, 401);
  if (request.method !== 'GET') {
    const origin = applicationOrigin(dependencies.applicationOrigin);
    if (!origin) return json({ error: 'Invitations unavailable' }, 503);
    if (!hasTrustedOrigin(request, dependencies.applicationOrigin)
      || !await hasValidSessionCsrf(request, token, dependencies.sessions)) {
      return json({ error: 'Forbidden' }, 403);
    }
  }
  try {
    if (destinations) {
      let sourceGroupId: string;
      try { sourceGroupId = decodePathSegment(destinations[1]); }
      catch (error) { if (error instanceof URIError) throw new AuthInputError(); throw error; }
      const memberAccountIds = memberDestinationIdsInput(url.searchParams);
      const result = await dependencies.management.listMemberDestinations(session.accountId, sourceGroupId, memberAccountIds);
      return result === null ? json({ error: 'Not found' }, 404) : json({ members: result }, 200);
    }
    if (suggestions) {
      let groupId: string;
      try { groupId = decodePathSegment(suggestions[1]); }
      catch (error) { if (error instanceof URIError) throw new AuthInputError(); throw error; }
      const prefix = invitationSearchPrefixInput(url.searchParams);
      const result = await dependencies.management.searchAccounts(session.accountId, groupId, prefix);
      if (result.kind === 'not-found') return json({ error: 'Not found' }, 404);
      if (result.kind === 'limited') return json({ error: 'Too many attempts' }, 429, { 'Retry-After': '900' });
      return json({ emails: result.emails }, 200);
    }
    if (memberInvitation) {
      const input = memberInvitationInput(await readAuthBody(request));
      const result = await dependencies.invitations.inviteMember(session.accountId, input.sourceGroupId,
        input.memberAccountId, input.destinationGroupId);
      if (result === 'not-found') return json({ error: 'Not found' }, 404);
      if (result === 'already-member') return json({ error: 'This person already belongs to the destination group', code: 'already_member' }, 409);
      if (result === 'limited') return json({ error: 'Too many attempts' }, 429, { 'Retry-After': '900' });
      return json({ status: 'invitation_sent' }, 202);
    }
    if (collection) {
      let groupId: string;
      try { groupId = decodePathSegment(collection[1]); }
      catch (error) { if (error instanceof URIError) throw new AuthInputError(); throw error; }
      if (request.method === 'GET') {
        if (hasDuplicatePaginationParameter(url.searchParams)) throw new AuthInputError();
        const page = invitationPageInput(url.searchParams.get('limit'), url.searchParams.get('cursor'));
        const result = await dependencies.management.list(session.accountId, groupId, page);
        return result === null ? json({ error: 'Not found' }, 404) : json(result, 200);
      }
      const email = invitationEmailInput(await readAuthBody(request));
      if (request.method === 'DELETE') {
        const owner = await dependencies.management.revoke(session.accountId, groupId, email);
        return owner ? new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
          : json({ error: 'Not found' }, 404);
      }
      const result = await dependencies.invitations.request(session.accountId, groupId, email);
      if (result === 'not-found') return json({ error: 'Not found' }, 404);
      if (result === 'limited') return json({ error: 'Too many attempts' }, 429, { 'Retry-After': '900' });
      return json({ status: 'invitation_sent' }, 202);
    }
    const acceptanceToken = invitationAcceptanceToken(await readAuthBody(request));
    if (!acceptanceToken || !await dependencies.invitations.accept(session.accountId, acceptanceToken)) {
      return json({ error: 'Invalid or expired invitation' }, 400);
    }
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof AuthInputError) return json({ error: 'Invalid invitation input' }, 400);
    if (error instanceof AuthBodyError) return json({ error: 'Invalid invitation request' }, error.status);
    if (error instanceof InvitationDeliveryError) return json({ error: 'Invitation delivery unavailable' }, 503);
    throw error;
  }
}
