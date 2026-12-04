import assert from 'node:assert/strict';
import test from 'node:test';
import { GroupInputError } from '../src/domain/groups.ts';
import { MemberInputError } from '../src/domain/members.ts';
import { groupPageInput } from '../src/adapters/http/validation/groups.ts';
import { memberPageInput } from '../src/adapters/http/validation/members.ts';

test('group page parser preserves defaults, maximum page size and domain error mapping', () => {
  assert.deepEqual(groupPageInput(null, null), { limit: 20, cursor: null });
  assert.deepEqual(groupPageInput('50', 'last-id'), { limit: 50, cursor: 'last-id' });
  for (const limit of ['', '0', '-1', '51', '100', '1.5', '01', ' 2', 'Infinity']) {
    assert.throws(() => groupPageInput(limit, null), GroupInputError);
  }
  for (const cursor of ['', ' ', 'x'.repeat(513)]) {
    assert.throws(() => groupPageInput(null, cursor), GroupInputError);
  }
});

test('member page parser preserves bounds and maps invalid input to the existing member error', () => {
  assert.deepEqual(memberPageInput(null, null), { limit: 20, cursor: null });
  assert.deepEqual(memberPageInput('50', 'member-id'), { limit: 50, cursor: 'member-id' });
  for (const limit of ['0', '51', '01', '1.5', '-1']) {
    assert.throws(() => memberPageInput(limit, null), MemberInputError);
  }
  for (const cursor of ['', ' ', 'x'.repeat(513)]) {
    assert.throws(() => memberPageInput(null, cursor), MemberInputError);
  }
});
