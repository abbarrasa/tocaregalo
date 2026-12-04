import assert from 'node:assert/strict';
import test from 'node:test';
import { EventInputError, eventCursor } from '../src/domain/events.ts';
import { eventCreationInput, eventPageInput } from '../src/adapters/http/validation/events.ts';

test('event creation parser requires an explicit nullable safe-integer closure without coercion', () => {
  assert.deepEqual(eventCreationInput({ closureAtMs: null }), { closureAtMs: null });
  assert.deepEqual(eventCreationInput({ closureAtMs: 1234, groupId: 'ignored' }), { closureAtMs: 1234 });
  for (const input of [null, [], {}, { closureAtMs: undefined }, { closureAtMs: '1234' },
    { closureAtMs: true }, { closureAtMs: 1.5 }, { closureAtMs: NaN }, { closureAtMs: Infinity },
    { closureAtMs: Number.MAX_SAFE_INTEGER + 1 }]) {
    assert.throws(() => eventCreationInput(input), EventInputError);
  }
});

test('event page parser preserves defaults, maximum page size and versioned cursors', () => {
  assert.deepEqual(eventPageInput(null, null), { limit: 20, cursor: null });
  assert.deepEqual(eventPageInput('50', eventCursor({ createdAtMs: 1000, id: 'event-id' })), {
    limit: 50, cursor: { createdAtMs: 1000, id: 'event-id' },
  });
});

test('event page parser rejects invalid bounds and cursor representations', () => {
  for (const size of ['', '0', '51', '-1', '01', '1.5', ' 2', 'Infinity']) {
    assert.throws(() => eventPageInput(size, null), EventInputError);
  }
  for (const cursor of ['', ' ', 'x'.repeat(513), 'old-id', '[2,1000,"id"]', '[1,1.5,"id"]',
    '[1,1000,""]', '[1,"1000","id"]', '[1,1000,"id",4]', '{}']) {
    assert.throws(() => eventPageInput(null, cursor), EventInputError);
  }
});
