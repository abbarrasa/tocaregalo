import type { Session } from '../../models/session.ts';

export interface SessionStore {
  insert(session: Session): Promise<void>;
  insertForCredential(session: Session, passwordHash: string): Promise<boolean>;
  findActive(tokenHash: string, nowMs: number): Promise<Session | null>;
  remove(tokenHash: string): Promise<void>;
}
