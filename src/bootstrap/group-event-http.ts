import type { D1Database } from '@cloudflare/workers-types';
import type { SessionService } from '../application/session-service.ts';
import { GroupService } from '../application/group-service.ts';
import { EventService } from '../application/event-service.ts';
import { GroupsRepository } from '../adapters/persistence/d1/groups-repository.ts';
import { EventsRepository } from '../adapters/persistence/d1/events-repository.ts';
import { UuidGenerator } from '../adapters/infrastructure/runtime/uuid-generator.ts';
import { SystemClock } from '../adapters/infrastructure/runtime/system-clock.ts';
import { handleGroupRequest } from '../adapters/http/group-routes.ts';
import { handleEventRequest } from '../adapters/http/event-routes.ts';

export interface GroupEventHttpSettings {
  DB: D1Database;
  APP_ORIGIN: string;
}

export function handleGroupHttp(
  request: Request,
  settings: GroupEventHttpSettings,
  sessions: SessionService,
): Promise<Response> {
  return handleGroupRequest(request, {
    groups: new GroupService(new GroupsRepository(settings.DB), new UuidGenerator(), new SystemClock()),
    sessions,
    applicationOrigin: settings.APP_ORIGIN,
  });
}

export function handleEventHttp(
  request: Request,
  settings: GroupEventHttpSettings,
  sessions: SessionService,
): Promise<Response> {
  return handleEventRequest(request, {
    events: new EventService(new EventsRepository(settings.DB), new UuidGenerator(), new SystemClock()),
    sessions,
    applicationOrigin: settings.APP_ORIGIN,
  });
}
