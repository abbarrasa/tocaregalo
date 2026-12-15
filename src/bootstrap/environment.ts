import type { D1Database } from '@cloudflare/workers-types';
import type { RecipientKeySettings } from '../adapters/infrastructure/crypto/recipient-key.ts';
import type { MailSettings } from './configuration.ts';

export interface Env extends RecipientKeySettings, MailSettings {
  DB: D1Database;
  APP_ORIGIN: string;
  APP_PUBLIC_URL: string;
  SESSION_TTL_SECONDS: string;
  EMAIL_VERIFICATION_TTL_SECONDS: string;
  PASSWORD_RECOVERY_TTL_SECONDS: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;
  LOCAL_COUNTRY_PHONE_PREFIX?: string;
}
