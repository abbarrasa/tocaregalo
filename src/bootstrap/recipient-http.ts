import type { D1Database } from '@cloudflare/workers-types';
import type { SessionService } from '../application/session-service.ts';
import { RecipientService } from '../application/recipient-service.ts';
import { RecipientsRepository } from '../adapters/persistence/d1/recipients-repository.ts';
import type { RecipientKeySettings } from '../adapters/infrastructure/crypto/recipient-key.ts';
import { createRecipientProtection } from './configuration.ts';
import { handleRecipientRequest } from '../adapters/http/recipient-routes.ts';

export interface RecipientHttpSettings extends RecipientKeySettings {
  DB: D1Database;
}

export function handleRecipientHttp(request: Request, settings: RecipientHttpSettings, sessions: SessionService): Promise<Response> {
  return handleRecipientRequest(request, {
    sessions,
    recipients: new RecipientService(new RecipientsRepository(settings.DB), createRecipientProtection(settings)),
  });
}
