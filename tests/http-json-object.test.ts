import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthInputError } from '../src/domain/authentication.ts';
import { authObject } from '../src/adapters/http/validation/json-object.ts';

test('authObject accepts JSON objects including empty objects', () => {
  assert.deepEqual(authObject({}), {});
  assert.deepEqual(authObject({ field: 'value' }), { field: 'value' });
});

test('authObject rejects null, arrays and primitive JSON values with AuthInputError', () => {
  for (const value of [null, [], ['value'], 'value', 1, true]) {
    assert.throws(() => authObject(value), AuthInputError);
  }
});
