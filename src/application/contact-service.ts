import type { ContactActions } from './ports/incoming/contact.ts';
import type { ContactRateLimit, ContactSender } from './ports/outgoing/contact.ts';
import { ContactDeliveryError } from './errors/contact-errors.ts';
import { validateContactInquiry } from '../domain/contact-inquiry.ts';

export class ContactService implements ContactActions {
  private readonly sender: ContactSender;
  private readonly limiter: ContactRateLimit;

  constructor(sender: ContactSender, limiter: ContactRateLimit) {
    this.sender = sender; this.limiter = limiter;
  }

  async submit(ip: string, value: unknown): Promise<'sent' | 'limited' | { invalid: Readonly<Record<string, string>> }> {
    const validated = validateContactInquiry(value);
    if (!validated.valid) return { invalid: validated.fields };
    if (!await this.limiter.allowContact(ip)) return 'limited';
    try { await this.sender.send(validated.inquiry); }
    catch { throw new ContactDeliveryError(); }
    return 'sent';
  }
}
