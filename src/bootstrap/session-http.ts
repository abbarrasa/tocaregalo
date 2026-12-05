import type { D1Database } from '@cloudflare/workers-types';
import type { SessionService } from '../application/session-service.ts';
import { CurrentAccountService } from '../application/current-account-service.ts';
import { AccountsRepository } from '../adapters/persistence/d1/accounts-repository.ts';
import { handleSessionRequest } from '../adapters/http/session-routes.ts';

export interface SessionHttpSettings {
  DB: D1Database;
  APP_ORIGIN: string;
}

export function handleSessionHttp(request: Request, settings: SessionHttpSettings, sessions: SessionService): Promise<Response> {
  return handleSessionRequest(request, {
    sessions,
    accounts: new CurrentAccountService(new AccountsRepository(settings.DB)),
    applicationOrigin: settings.APP_ORIGIN,
  });
}
