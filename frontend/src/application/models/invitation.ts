export type Invitation = Readonly<{
  email: string; createdAtMs: number; expiresAtMs: number; status: 'pending' | 'expired' | 'accepted';
}>;
