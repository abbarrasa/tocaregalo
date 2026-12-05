import type { OwnRecipient } from '../../models/event.ts';
export interface RecipientClient { find(eventId: string): Promise<OwnRecipient> }
