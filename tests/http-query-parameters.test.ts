import assert from 'node:assert/strict';
import test from 'node:test';
import { hasDuplicatePaginationParameter } from '../src/adapters/http/validation/query-parameters.ts';

test('pagination query cardinality accepts absent and single limit/cursor values', () => {
  for (const query of ['', 'limit=20', 'cursor=abc', 'limit=20&cursor=abc']) {
    assert.equal(hasDuplicatePaginationParameter(new URLSearchParams(query)), false);
  }
});

test('pagination query cardinality rejects repeated limit or cursor values', () => {
  for (const query of ['limit=10&limit=20', 'cursor=a&cursor=b', 'limit=10&limit=20&cursor=a']) {
    assert.equal(hasDuplicatePaginationParameter(new URLSearchParams(query)), true);
  }
});
