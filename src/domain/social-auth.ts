/** Stable identifier used to namespace provider identities and OAuth state. */
export type SocialProviderId = string;

export function canAdoptVerifiedAccount(emailVerifiedAtMs: number | null): boolean {
  return emailVerifiedAtMs !== null && Number.isSafeInteger(emailVerifiedAtMs);
}

export type SocialIdentity = Readonly<{
  subject: string;
  email: string;
  displayName: string;
  emailVerified: true;
}>;
