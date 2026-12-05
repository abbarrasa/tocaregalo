export type Account = Readonly<{
  id: string; email: string; displayName: string; lastName: string | null;
  phone: string | null; emailVerifiedAtMs: number | null;
}>;
export type RegistrationInput = Readonly<{
  name: string; email: string; password: string; lastName?: string; phone?: string;
}>;
export type ProfileUpdateInput = Readonly<{
  name: string; email: string; lastName?: string; phone?: string;
  currentPassword?: string; newPassword?: string;
}>;
export type ProfileUpdateResult = Readonly<{ account: Account; passwordChanged: boolean }>;
