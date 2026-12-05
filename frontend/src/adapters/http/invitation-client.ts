import type { Invitation } from '../../application/models/invitation.ts';
import type { InvitationClient } from '../../application/ports/outgoing/invitation-client.ts';
import { ApplicationError } from '../../application/errors/application-error.ts';
import { isRecord, readJson, type HttpClient } from './http-client.ts';
import { pageQuery, parsePage } from './pagination.ts';
import type { Page } from '../../application/models/pagination.ts';

function invitation(value: unknown): Invitation {
  if (!isRecord(value) || typeof value.email !== 'string' || !value.email.trim()
    || typeof value.createdAtMs !== 'number' || !Number.isSafeInteger(value.createdAtMs)
    || typeof value.expiresAtMs !== 'number' || !Number.isSafeInteger(value.expiresAtMs)
    || (value.status !== 'pending' && value.status !== 'expired' && value.status !== 'accepted')) throw new ApplicationError('unavailable');
  return { email: value.email, createdAtMs: value.createdAtMs, expiresAtMs: value.expiresAtMs, status: value.status };
}
export function invitationClientFor(http: HttpClient): InvitationClient {
  const path = (id: string) => '/api/groups/' + encodeURIComponent(id) + '/invitations';
  async function mutate(url: string, body: unknown, method?: 'DELETE') {
    const response = await http.request(url, body, true, method); await response.body?.cancel();
  }
  return {
    async list(id, cursor) { return parsePage(await readJson(await http.request(path(id) + pageQuery(cursor))), 'invitations', invitation, cursor); },
    async send(id, email) { await mutate(path(id), { email }); },
    async revoke(id, email) { await mutate(path(id), { email }, 'DELETE'); },
    async accept(token) { await mutate('/api/invitations/accept', { token }); },
  };
}
