import type { ContactInquiry } from '../../../domain/contact-inquiry.ts';

export interface ContactActions {
  submit(ip: string, value: unknown): Promise<'sent' | 'limited' | { invalid: Readonly<Record<string, string>> }>;
}

export type { ContactInquiry };
