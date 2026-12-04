import { AuthInputError, normalizeLoginIdentifier, passwordInput } from '../../../domain/authentication.ts';
import { isPasswordRecoveryToken } from '../../../domain/password-recovery.ts';
import { authObject } from './json-object.ts';

export function recoveryIdentifierInput(value: unknown, defaultPrefix?: string): string {
  if (typeof value !== 'string') throw new AuthInputError();
  return normalizeLoginIdentifier(value, defaultPrefix);
}

export function recoveryConfirmationInput(value: unknown): { token: string; password: string } | null {
  const body = authObject(value);
  if (!isPasswordRecoveryToken(body.token)) return null;
  return { token: body.token, password: passwordInput(body.newPassword) };
}
