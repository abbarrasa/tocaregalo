import assert from 'node:assert/strict';
import test from 'node:test';
import { MemberService, type MemberStore } from '../src/application/member-service.ts';
import type { Clock } from '../src/application/ports/outgoing/clock.ts';

test('member service distinguishes inaccessible lists and delegates removal with server time', async () => {
  const store: MemberStore = {
    async listForMember(group, actor, limit, after) {
      if (actor !== 'owner') return null;
      if (group === 'empty') return [];
      assert.equal(limit, 2); assert.equal(after, null);
      return [
        { accountId: 'a', displayName: 'Alice', joinedAtMs: 0, isOwner: false },
        { accountId: 'owner', displayName: 'Owner', joinedAtMs: 0, isOwner: true },
      ];
    },
    async removeForOwner(group, actor, target, now) {
      assert.equal(group, 'group'); assert.equal(now, 1000);
      return actor !== 'owner' ? 'not-found' : target === actor ? 'owner-protected' : 'ok';
    },
  };
  let redraws = 0;
  const service = new MemberService(store, { async redrawAfterRemoval(actor, group) {
    assert.equal(actor, 'owner'); assert.equal(group, 'group'); redraws++;
  } }, { now: () => 1000 } satisfies Clock);
  assert.equal(await service.list('other', 'group', { limit: 1, cursor: null }), null);
  assert.deepEqual(await service.list('owner', 'empty', { limit: 1, cursor: null }), { members: [], nextCursor: null });
  assert.deepEqual(await service.list('owner', 'group', { limit: 1, cursor: null }), {
    members: [{ accountId: 'a', displayName: 'Alice', joinedAtMs: 0, isOwner: false }], nextCursor: 'a',
  });
  assert.equal(await service.remove('owner', 'group', 'member'), 'ok');
  assert.equal(await service.remove('owner', 'group', 'owner'), 'owner-protected');
  assert.equal(await service.remove('other', 'group', 'member'), 'not-found');
  assert.equal(redraws, 1);
});
