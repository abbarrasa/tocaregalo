import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthInputError } from '../src/domain/authentication.ts';
import { profileBodyInput } from '../src/adapters/http/validation/profile.ts';

test('profile body parser delegates normalization and optional values to domain rules', () => {
  assert.deepEqual(profileBodyInput({ name: ' Ada ', email: ' ADA@EXAMPLE.TEST ' }), {
    name: 'Ada', email: 'ada@example.test', lastName: null, phone: null,
    currentPassword: null, newPassword: null,
  });
});

test('profile body parser preserves field errors for invalid values and password requirements', () => {
  assert.throws(() => profileBodyInput({ name: '', email: 'bad', newPassword: 'short' }), (error: unknown) => {
    assert.ok(error instanceof AuthInputError);
    assert.deepEqual(Object.keys(error.fields).sort(), ['email', 'name', 'newPassword']);
    return true;
  });
});
