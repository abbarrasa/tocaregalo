import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthInputError } from '../src/domain/authentication.ts';
import { loginBodyInput, registrationBodyInput } from '../src/adapters/http/validation/authentication.ts';

test('registration body parser delegates normalization and optional fields to domain policy', () => {
  assert.deepEqual(registrationBodyInput({ email: ' Alice@EXAMPLE.TEST ', name: ' Alice ', password: 'abcdef' }), {
    email: 'alice@example.test', name: 'Alice', password: 'abcdef', lastName: null, phone: null,
  });
  assert.equal(registrationBodyInput({ email: 'a@example.test', name: 'A', password: 'abcdef',
    phone: '+34 (612) 345-678' }).phone, '+34612345678');
  assert.throws(() => registrationBodyInput({ email: 'bad', name: 'A', password: 'abcdef' }), AuthInputError);
});

test('login body parser normalizes email and phone with the configured local prefix', () => {
  assert.deepEqual(loginBodyInput({ identifier: ' Alice@EXAMPLE.TEST ', password: '      ' }), {
    identifier: 'alice@example.test', password: '      ',
  });
  assert.equal(loginBodyInput({ identifier: '612345678', password: 'abcdef' }, '+55').identifier, '+55612345678');
  assert.throws(() => loginBodyInput({ identifier: 'invalid', password: 'abcdef' }), AuthInputError);
});
