import type { OwnRecipient } from '../../application/models/event.ts';
import type { RecipientClient } from '../../application/ports/outgoing/recipient-client.ts';
import { ApplicationError } from '../../application/errors/application-error.ts';
import { isRecord, readJson, type HttpClient } from './http-client.ts';

export function recipientClientFor(http: HttpClient): RecipientClient {
  return {
    async find(eventId) {
      const value = await readJson(await http.request('/api/events/' + encodeURIComponent(eventId) + '/recipient'));
      if (!isRecord(value) || typeof value.drawId !== 'string' || !value.drawId.trim() || !isRecord(value.recipient)
        || typeof value.recipient.accountId !== 'string' || !value.recipient.accountId.trim()
        || typeof value.recipient.displayName !== 'string' || !value.recipient.displayName.trim()) throw new ApplicationError('unavailable');
      return { drawId: value.drawId, recipient: { accountId: value.recipient.accountId, displayName: value.recipient.displayName } };
    },
  };
}
