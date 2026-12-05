import { WebCryptoRecipientProtection } from '../adapters/infrastructure/crypto/web-crypto-recipient-protection.ts';
import { loadRecipientDecryptionKey, loadRecipientKey, type RecipientKeySettings } from '../adapters/infrastructure/crypto/recipient-key.ts';
import { ResendTransport } from '../adapters/infrastructure/mail/resend-transport.ts';

export interface MailSettings {
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  APP_ENV?: string;
  RESEND_TEST_MODE?: string | boolean;
  RESEND_TEST_RECIPIENT_EMAIL?: string;
}

export function createMailDelivery(settings: MailSettings): ResendTransport {
  return new ResendTransport({
    apiKey: settings.RESEND_API_KEY,
    fromEmail: settings.RESEND_FROM_EMAIL,
    appEnvironment: settings.APP_ENV,
    testMode: settings.RESEND_TEST_MODE,
    testRecipientEmail: settings.RESEND_TEST_RECIPIENT_EMAIL,
  });
}

export function createRecipientProtection(settings: RecipientKeySettings): WebCryptoRecipientProtection {
  return new WebCryptoRecipientProtection(
    () => loadRecipientKey(settings),
    id => loadRecipientDecryptionKey(settings, id),
  );
}
