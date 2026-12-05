import type { Group, GroupPageInput } from '../domain/groups.ts';
import { normalizedName } from '../domain/validation.ts';
import type { GroupStore } from './ports/outgoing/group-store.ts';
import type { Clock } from './ports/outgoing/clock.ts';
import type { IdGenerator } from './ports/outgoing/id-generator.ts';
import type { GroupActions } from './ports/incoming/group-events.ts';

export type { GroupStore } from './ports/outgoing/group-store.ts';

export class GroupService implements GroupActions {
  private readonly store: GroupStore;
  private readonly clock: Clock;
  private readonly ids: IdGenerator;
  constructor(store: GroupStore, ids: IdGenerator, clock: Clock) { this.store = store; this.ids = ids; this.clock = clock; }

  async create(actorAccountId: string, name: string): Promise<Group> {
    const group = { id: this.ids.generate(), name: normalizedName(name), createdAtMs: this.clock.now(), ownerAccountId: actorAccountId };
    await this.store.create(actorAccountId, group);
    return group;
  }

  async find(actorAccountId: string, groupId: string): Promise<Group | null> {
    return this.store.findForAccount(groupId, actorAccountId);
  }

  async list(actorAccountId: string, page: GroupPageInput) {
    const rows = await this.store.listForAccount(actorAccountId, page.limit + 1, page.cursor);
    const groups = rows.slice(0, page.limit);
    return { groups, nextCursor: rows.length > page.limit ? groups[groups.length - 1].id : null };
  }
}
