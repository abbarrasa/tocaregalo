import type { Invitation } from '../../models/invitation.ts';
import type { Page } from '../../models/pagination.ts';
export interface InvitationClient {
  list(groupId: string, cursor: string | null): Promise<Page<Invitation>>;
  send(groupId: string, email: string): Promise<void>;
  revoke(groupId: string, email: string): Promise<void>;
  accept(token: string): Promise<void>;
}
