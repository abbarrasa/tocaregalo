import type { GroupMember, MemberRemovalResult } from '../domain/members.ts';
import type { PageInput } from '../domain/pagination.ts';
import { requireTimestamp } from '../domain/validation.ts';
import type { MemberStore } from './ports/outgoing/member-store.ts';
import type { EventRedraws } from './ports/incoming/events.ts';
import type { Clock } from './ports/outgoing/clock.ts';

export type { MemberStore } from './ports/outgoing/member-store.ts';
export type { EventRedraws as MemberRedraws } from './ports/incoming/events.ts';

export class MemberRedrawPending extends Error {
  constructor(cause: unknown) {
    super('Membership removed; event redraw pending.', { cause }); this.name = 'MemberRedrawPending';
  }
}

export class MemberService {
  private readonly store: MemberStore;
  private readonly clock: Clock;
  private readonly redraws: EventRedraws;
  constructor(store: MemberStore, redraws: EventRedraws, clock: Clock) {
    this.store = store; this.clock = clock; this.redraws = redraws;
  }

  async list(actorAccountId: string, groupId: string, page: PageInput) {
    const rows = await this.store.listForMember(groupId, actorAccountId, page.limit + 1, page.cursor);
    if (rows === null) return null;
    const members = rows.slice(0, page.limit);
    return { members, nextCursor: rows.length > page.limit ? members[members.length - 1].accountId : null };
  }

  async remove(actorAccountId: string, groupId: string, accountId: string): Promise<MemberRemovalResult> {
    const nowMs = this.clock.now(); requireTimestamp(nowMs);
    const result = await this.store.removeForOwner(groupId, actorAccountId, accountId, nowMs);
    if (result === 'ok') {
      try { await this.redraws.redrawAfterRemoval(actorAccountId, groupId); }
      catch (error) { throw new MemberRedrawPending(error); }
    }
    return result;
  }
}
