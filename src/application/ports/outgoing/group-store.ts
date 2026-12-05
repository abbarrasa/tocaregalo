import type { Group } from '../../../domain/groups.ts';

export interface GroupStore {
  create(actorAccountId: string, group: Omit<Group, 'ownerAccountId'>): Promise<void>;
  findForAccount(groupId: string, actorAccountId: string): Promise<Group | null>;
  listForAccount(actorAccountId: string, limit: number, afterId: string | null): Promise<Group[]>;
}
