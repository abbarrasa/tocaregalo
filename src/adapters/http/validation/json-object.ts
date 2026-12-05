import { AuthInputError } from '../../../domain/authentication.ts';

export function authObject(value: unknown): Record<string, unknown> {
  if (!isJsonObject(value)) throw new AuthInputError();
  return value;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
