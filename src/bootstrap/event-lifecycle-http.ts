import type { D1Database } from '@cloudflare/workers-types';
import type { SessionService } from '../application/session-service.ts';
import { MemberService } from '../application/member-service.ts';
import { EventLifecycleService } from '../application/event-lifecycle-service.ts';
import { EventLifecycleRepository } from '../adapters/persistence/d1/event-lifecycle-repository.ts';
import { MembersRepository } from '../adapters/persistence/d1/members-repository.ts';
import { secureRandomIndex } from '../adapters/infrastructure/crypto/secure-random-index.ts';
import type { RecipientKeySettings } from '../adapters/infrastructure/crypto/recipient-key.ts';
import { UuidGenerator } from '../adapters/infrastructure/runtime/uuid-generator.ts';
import { SystemClock } from '../adapters/infrastructure/runtime/system-clock.ts';
import { createRecipientProtection } from './configuration.ts';
import { handleEventLifecycleRequest } from '../adapters/http/event-lifecycle-routes.ts';
import { handleMemberRequest } from '../adapters/http/member-routes.ts';

export interface EventLifecycleHttpSettings extends RecipientKeySettings {
  DB: D1Database;
  APP_ORIGIN: string;
}

function createEventLifecycle(settings: EventLifecycleHttpSettings): EventLifecycleService {
  return new EventLifecycleService(
    new EventLifecycleRepository(settings.DB),
    createRecipientProtection(settings),
    secureRandomIndex,
    new UuidGenerator(),
    new SystemClock(),
  );
}

export function handleEventLifecycleHttp(
  request: Request,
  settings: EventLifecycleHttpSettings,
  sessions: SessionService,
): Promise<Response> {
  return handleEventLifecycleRequest(request, {
    lifecycle: createEventLifecycle(settings),
    sessions,
    applicationOrigin: settings.APP_ORIGIN,
  });
}

export function handleMemberHttp(
  request: Request,
  settings: EventLifecycleHttpSettings,
  sessions: SessionService,
): Promise<Response> {
  return handleMemberRequest(request, {
    members: new MemberService(
      new MembersRepository(settings.DB),
      createEventLifecycle(settings),
      new SystemClock(),
    ),
    sessions,
    applicationOrigin: settings.APP_ORIGIN,
  });
}
