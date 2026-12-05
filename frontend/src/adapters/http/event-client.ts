import type { GroupEvent } from '../../application/models/event.ts';
import type { EventClient } from '../../application/ports/outgoing/event-client.ts';
import { ApplicationError } from '../../application/errors/application-error.ts';
import { isRecord, readJson, type HttpClient } from './http-client.ts';
import { pageQuery, parsePage } from './pagination.ts';
import type { Page } from '../../application/models/pagination.ts';

function event(value: unknown): GroupEvent {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id.trim()
    || typeof value.groupId !== 'string' || !value.groupId.trim()
    || typeof value.createdAtMs !== 'number' || !Number.isSafeInteger(value.createdAtMs)
    || !(value.closureAtMs === null || (typeof value.closureAtMs === 'number' && Number.isSafeInteger(value.closureAtMs)))) throw new ApplicationError('unavailable');
  return { id: value.id, groupId: value.groupId, createdAtMs: value.createdAtMs, closureAtMs: value.closureAtMs };
}
function groupEvent(value: unknown, groupId: string): GroupEvent {
  const parsed = event(value); if (parsed.groupId !== groupId) throw new ApplicationError('unavailable'); return parsed;
}
function collection(groupId: string) { return '/api/groups/' + encodeURIComponent(groupId) + '/events'; }
export function eventClientFor(http: HttpClient): EventClient {
  return {
    async list(groupId, cursor) {
      return parsePage(await readJson(await http.request(collection(groupId) + pageQuery(cursor))), 'events', value => groupEvent(value, groupId), cursor);
    },
    async create(groupId, closureAtMs) {
      const value = await readJson(await http.request(collection(groupId), { closureAtMs }, true));
      if (!isRecord(value)) throw new ApplicationError('unavailable'); return groupEvent(value.event, groupId);
    },
    async find(id) {
      const value = await readJson(await http.request('/api/events/' + encodeURIComponent(id)));
      if (!isRecord(value)) throw new ApplicationError('unavailable');
      const parsed = event(value.event); if (parsed.id !== id) throw new ApplicationError('unavailable'); return parsed;
    },
  };
}
