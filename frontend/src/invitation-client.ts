import { ApiError, isRecord, readJson, type HttpClient } from './http-client.ts';
import { pageQuery, parsePage, type Page } from './pagination.ts';

export type Invitation = Readonly<{
  email: string; createdAtMs: number; expiresAtMs: number; status: 'pending' | 'expired' | 'accepted';
}>;
export type InvitationDestination = Readonly<{ id: string; name: string }>;
export type MemberInvitationDestinations = Readonly<{ memberAccountId: string; destinations: readonly InvitationDestination[] }>;
export interface InvitationClient {
  searchEmails(groupId: string, prefix: string): Promise<readonly string[]>;
  list(groupId: string, cursor: string | null): Promise<Page<Invitation>>;
  destinationsForMembers(sourceGroupId: string, memberAccountIds: readonly string[]): Promise<readonly MemberInvitationDestinations[]>;
  send(groupId: string, email: string): Promise<void>;
  inviteMember(sourceGroupId: string, memberAccountId: string, destinationGroupId: string): Promise<void>;
  revoke(groupId: string, email: string): Promise<void>;
  accept(token: string): Promise<void>;
}
function invitation(value: unknown): Invitation {
  if (!isRecord(value) || typeof value.email !== 'string' || !value.email.trim()
    || typeof value.createdAtMs !== 'number' || !Number.isSafeInteger(value.createdAtMs)
    || typeof value.expiresAtMs !== 'number' || !Number.isSafeInteger(value.expiresAtMs)
    || (value.status !== 'pending' && value.status !== 'expired' && value.status !== 'accepted')) throw new ApiError(502);
  return { email: value.email, createdAtMs: value.createdAtMs, expiresAtMs: value.expiresAtMs, status: value.status };
}
function memberDestinations(value: unknown): MemberInvitationDestinations {
  if (!isRecord(value) || typeof value.memberAccountId !== 'string' || !value.memberAccountId.trim()
    || !Array.isArray(value.destinations)) throw new ApiError(502);
  const destinations = value.destinations.map(item => {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id.trim()
      || typeof item.name !== 'string' || !item.name.trim()) throw new ApiError(502);
    return { id: item.id, name: item.name };
  });
  if (new Set(destinations.map(item => item.id)).size !== destinations.length) throw new ApiError(502);
  return { memberAccountId: value.memberAccountId, destinations };
}
export function invitationClientFor(http: HttpClient): InvitationClient {
  const path = (id: string) => '/api/groups/' + encodeURIComponent(id) + '/invitations';
  async function mutate(url: string, body: unknown, method?: 'DELETE') {
    const response = await http.request(url, body, true, method); await response.body?.cancel();
  }
  return {
    async searchEmails(id, prefix) {
      const query = new URLSearchParams({ prefix });
      const value = await readJson(await http.request('/api/groups/' + encodeURIComponent(id) + '/invitation-suggestions?' + query));
      if (!isRecord(value) || !Array.isArray(value.emails) || value.emails.length > 8) throw new ApiError(502);
      const emails: string[] = [];
      for (const item of value.emails) {
        if (typeof item !== 'string' || item.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item)) throw new ApiError(502);
        emails.push(item);
      }
      if (new Set(emails).size !== emails.length) throw new ApiError(502);
      return emails;
    },
    async list(id, cursor) { return parsePage(await readJson(await http.request(path(id) + pageQuery(cursor))), 'invitations', invitation, cursor); },
    async destinationsForMembers(sourceGroupId, memberAccountIds) {
      const query = new URLSearchParams(); for (const id of memberAccountIds) query.append('memberId', id);
      const value = await readJson(await http.request('/api/groups/' + encodeURIComponent(sourceGroupId) + '/invitation-destinations?' + query));
      if (!isRecord(value) || !Array.isArray(value.members)) throw new ApiError(502);
      const members = value.members.map(memberDestinations);
      if (members.length !== memberAccountIds.length || new Set(members.map(item => item.memberAccountId)).size !== members.length
        || memberAccountIds.some(id => !members.some(item => item.memberAccountId === id))) throw new ApiError(502);
      return members;
    },
    async send(id, email) { await mutate(path(id), { email }); },
    async inviteMember(sourceGroupId, memberAccountId, destinationGroupId) {
      await mutate('/api/invitations/member', { sourceGroupId, memberAccountId, destinationGroupId });
    },
    async revoke(id, email) { await mutate(path(id), { email }, 'DELETE'); },
    async accept(token) { await mutate('/api/invitations/accept', { token }); },
  };
}
