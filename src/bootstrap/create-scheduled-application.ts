import type { D1Database } from '@cloudflare/workers-types';
import { EventLifecycleService } from '../application/event-lifecycle-service.ts';
import { ScheduledEventService } from '../application/scheduled-event-service.ts';
import { DrawNotificationService } from '../application/draw-notification-service.ts';
import { EventLifecycleRepository } from '../adapters/persistence/d1/event-lifecycle-repository.ts';
import { EventProcessingRepository } from '../adapters/persistence/d1/event-processing-repository.ts';
import { DrawNotificationsRepository } from '../adapters/persistence/d1/draw-notifications-repository.ts';
import { DrawNotificationEmailSender } from '../adapters/infrastructure/mail/draw-notification-email-sender.ts';
import { UuidGenerator } from '../adapters/infrastructure/runtime/uuid-generator.ts';
import { SystemClock } from '../adapters/infrastructure/runtime/system-clock.ts';
import { secureRandomIndex } from '../adapters/infrastructure/crypto/secure-random-index.ts';
import type { RecipientKeySettings } from '../adapters/infrastructure/crypto/recipient-key.ts';
import { createMailDelivery, createRecipientProtection, type MailSettings } from './configuration.ts';

export interface ScheduledApplicationEnvironment extends RecipientKeySettings, MailSettings {
  DB: D1Database;
  APP_PUBLIC_URL: string;
}

export async function runScheduledApplication(env: ScheduledApplicationEnvironment): Promise<void> {
  const lifecycle = new EventLifecycleService(new EventLifecycleRepository(env.DB), createRecipientProtection(env),
    secureRandomIndex, new UuidGenerator(), new SystemClock());
  const report = await new ScheduledEventService(new EventProcessingRepository(env.DB), lifecycle, new SystemClock()).run();
  // Aggregate counts only: never log recipients, tokens, keys or raw database errors.
  console.info('Scheduled event processing', JSON.stringify(report));
  const notifications = await new DrawNotificationService(new DrawNotificationsRepository(env.DB),
    new DrawNotificationEmailSender(createMailDelivery(env), env.APP_PUBLIC_URL), new UuidGenerator(), new SystemClock()).run();
  console.info('Email notification processing', JSON.stringify(notifications));
}
