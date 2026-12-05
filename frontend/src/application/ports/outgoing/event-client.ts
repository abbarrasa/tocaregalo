import type { GroupEvent } from '../../models/event.ts';
import type { Page } from '../../models/pagination.ts';
export interface EventClient {
  list(groupId: string, cursor: string | null): Promise<Page<GroupEvent>>;
  create(groupId: string, closureAtMs: number | null): Promise<GroupEvent>;
  find(id: string): Promise<GroupEvent>;
}
