export type Account = Readonly<{
  id: string;
  email: string;
  displayName: string;
  lastName: string | null;
  phone: string | null;
  createdAtMs: number;
  emailVerifiedAtMs: number | null;
}>;

export type RegisteredAccount = Omit<Account, 'emailVerifiedAtMs'>;
export type ProfileAccount = Account;
