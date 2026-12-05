import type { Group, Member } from '../../models/group.ts';
import type { Page } from '../../models/pagination.ts';
export interface GroupClient {
  list(cursor: string | null): Promise<Page<Group>>;
  create(name: string): Promise<Group>;
  find(id: string): Promise<Group>;
  members(id: string, cursor: string | null): Promise<Page<Member>>;
  removeMember(id: string, accountId: string): Promise<void>;
}
