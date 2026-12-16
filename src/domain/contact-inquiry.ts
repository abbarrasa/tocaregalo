import { AuthInputError, normalizeEmail } from './authentication.ts';

export type ContactInquiry = Readonly<{
  name: string;
  email: string;
  subject: string;
  message: string;
}>;

export type ContactInquiryFields = Partial<Record<keyof ContactInquiry, string>>;
export type ContactInquiryValidation = Readonly<
  | { valid: true; inquiry: ContactInquiry }
  | { valid: false; fields: ContactInquiryFields }
>;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function characters(value: string): number { return [...value].length; }

export function validateContactInquiry(value: unknown): ContactInquiryValidation {
  if (!record(value)) return { valid: false, fields: { name: 'Introduce tu nombre.', email: 'Introduce un correo electrónico válido.', subject: 'Introduce un asunto.', message: 'Escribe tu consulta.' } };
  const fields: ContactInquiryFields = {};
  const rawName = typeof value.name === 'string' ? value.name.trim() : '';
  const rawEmail = typeof value.email === 'string' ? value.email : '';
  const subject = typeof value.subject === 'string' ? value.subject.trim() : '';
  const message = typeof value.message === 'string' ? value.message : '';
  let email = '';

  if (!rawName || characters(rawName) > 100 || /[\r\n\u0000-\u001f]/.test(rawName)) fields.name = 'Introduce tu nombre (máximo 100 caracteres).';
  try { email = normalizeEmail(rawEmail); } catch (error) {
    if (error instanceof AuthInputError) fields.email = 'Introduce un correo electrónico válido.';
    else throw error;
  }
  if (!subject || characters(subject) > 200 || /[\r\n\u0000-\u001f]/.test(subject)) fields.subject = 'Introduce un asunto (máximo 200 caracteres).';
  if (!message.trim() || characters(message) > 2500) fields.message = 'Escribe tu consulta (máximo 2500 caracteres).';
  if (Object.keys(fields).length) return { valid: false, fields };
  return { valid: true, inquiry: { name: rawName, email, subject, message } };
}
