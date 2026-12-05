import type { EventCreation, EventPageInput, GroupEvent } from '../../../domain/events.ts';
import type { Group, GroupPageInput } from '../../../domain/groups.ts';

export interface GroupActions {
  create(actorAccountId: string, name: string): Promise<Group>;
  find(actorAccountId: string, groupId: string): Promise<Group | null>;
  list(actorAccountId: string, page: GroupPageInput): Promise<Readonly<{
    groups: readonly Group[];
    nextCursor: string | null;
  }>>;
}

export interface EventActions {
  create(actorAccountId: string, groupId: string, input: EventCreation): Promise<GroupEvent>;
  find(actorAccountId: string, eventId: string): Promise<GroupEvent | null>;
  list(actorAccountId: string, groupId: string, page: EventPageInput): Promise<Readonly<{
    events: readonly GroupEvent[];
    nextCursor: string | null;
  }> | null>;
}
