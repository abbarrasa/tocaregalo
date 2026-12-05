import { isEmailVerificationToken } from '../../../domain/email-verification.ts';
import { authObject } from './json-object.ts';

export function emailVerificationConfirmationToken(value: unknown): string | null {
  const body = authObject(value);
  return isEmailVerificationToken(body.token) ? body.token : null;
}
