import { AuthInputError, normalizeLoginIdentifier } from '../../../domain/authentication.ts';

export function recoveryIdentifierInput(value: unknown, defaultPrefix?: string): string {
  if (typeof value !== 'string') throw new AuthInputError();
  return normalizeLoginIdentifier(value, defaultPrefix);
}
