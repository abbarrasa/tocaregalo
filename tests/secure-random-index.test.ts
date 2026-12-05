import assert from 'node:assert/strict';
import test from 'node:test';
import { secureRandomIndex } from '../src/adapters/infrastructure/crypto/secure-random-index.ts';

test('secure random index respects valid exclusive bounds', () => {
  assert.equal(secureRandomIndex(1), 0);
  for (const bound of [2, 3, 7, 256, 2 ** 32]) {
    for (let sample = 0; sample < 100; sample++) {
      const value = secureRandomIndex(bound);
      assert.ok(Number.isInteger(value));
      assert.ok(value >= 0 && value < bound);
    }
  }
});

test('secure random index rejects invalid bounds', () => {
  for (const bound of [0, -1, 1.5, 2 ** 32 + 1, Number.NaN]) {
    assert.throws(() => secureRandomIndex(bound), RangeError);
  }
});
