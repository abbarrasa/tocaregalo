import type { Group, Member } from '../../application/models/group.ts';
import type { GroupClient } from '../../application/ports/outgoing/group-client.ts';
import { ApplicationError } from '../../application/errors/application-error.ts';
import { isRecord, readJson, type HttpClient } from './http-client.ts';
import { pageQuery as query, parsePage as page } from './pagination.ts';
import type { Page } from '../../application/models/pagination.ts';

function group(value: unknown): Group {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id.trim()
    || typeof value.name !== 'string' || !value.name.trim() || typeof value.ownerAccountId !== 'string'
    || !value.ownerAccountId.trim() || typeof value.createdAtMs !== 'number' || !Number.isSafeInteger(value.createdAtMs)) throw new ApplicationError('unavailable');
  return { id: value.id, name: value.name, ownerAccountId: value.ownerAccountId, createdAtMs: value.createdAtMs };
}
function member(value: unknown): Member {
  if (!isRecord(value) || typeof value.accountId !== 'string' || !value.accountId.trim()
    || typeof value.displayName !== 'string' || !value.displayName.trim() || typeof value.isOwner !== 'boolean'
    || typeof value.joinedAtMs !== 'number' || !Number.isSafeInteger(value.joinedAtMs)) throw new ApplicationError('unavailable');
  return { accountId: value.accountId, displayName: value.displayName, joinedAtMs: value.joinedAtMs, isOwner: value.isOwner };
}
function groupId(id: string): string { return '/api/groups/' + encodeURIComponent(id); }
export function groupClientFor(http: HttpClient): GroupClient {
  return {
    async list(cursor) { return page(await readJson(await http.request('/api/groups' + query(cursor))), 'groups', group, cursor); },
    async create(name) {
      const value = await readJson(await http.request('/api/groups', { name }, true));
      if (!isRecord(value)) throw new ApplicationError('unavailable'); return group(value.group);
    },
    async find(id) {
      const value = await readJson(await http.request(groupId(id)));
      if (!isRecord(value)) throw new ApplicationError('unavailable'); return group(value.group);
    },
    async members(id, cursor) { return page(await readJson(await http.request(groupId(id) + '/members' + query(cursor))), 'members', member, cursor); },
    async removeMember(id, accountId) {
      const response = await http.request(groupId(id) + '/members/' + encodeURIComponent(accountId), undefined, true, 'DELETE');
      await response.body?.cancel();
    },
  };
}
