import type { Session } from '../../models/session.ts';

export interface SessionActions {
  authenticate(token: string | null): Promise<Session | null>;
  revoke(token: string): Promise<void>;
  csrfToken(token: string): Promise<string>;
}
