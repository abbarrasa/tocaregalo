import { AuthInputError, normalizeEmail } from './authentication.ts';

export const invitationLifetimeMs = 7 * 24 * 60 * 60_000;

export type InvitationRecord = Readonly<{
  email: string; createdAtMs: number; expiresAtMs: number; accepted: boolean;
}>;

export function invitationStatus(accepted: boolean, expiresAtMs: number, nowMs: number): 'accepted' | 'expired' | 'pending' {
  return accepted ? 'accepted' : nowMs >= expiresAtMs ? 'expired' : 'pending';
}

export function invitationEmailInput(value: unknown): string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)
    || !('email' in value) || typeof value.email !== 'string') throw new AuthInputError();
  return normalizeEmail(value.email);
}

export function isInvitationToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}
