import type { ContactInquiry } from '../../../domain/contact-inquiry.ts';

export interface ContactSender {
  send(inquiry: ContactInquiry): Promise<void>;
}

export interface ContactRateLimit {
  allowContact(ip: string): Promise<boolean>;
}
