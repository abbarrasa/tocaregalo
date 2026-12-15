/** Return the canonical E.164-shaped value emitted by the phone input. */
export function normalizeInternationalPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  return digits ? `+${digits}` : '';
}
