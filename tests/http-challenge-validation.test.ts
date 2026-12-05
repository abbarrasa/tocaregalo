import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthInputError } from '../src/domain/authentication.ts';
import { emailVerificationConfirmationToken } from '../src/adapters/http/validation/email-verification.ts';
import { recoveryConfirmationInput } from '../src/adapters/http/validation/password-recovery.ts';

test('email verification confirmation parser distinguishes malformed bodies from invalid tokens', () => {
  const token = 'a'.repeat(64);
  assert.equal(emailVerificationConfirmationToken({ token }), token);
  assert.equal(emailVerificationConfirmationToken({ token: 'bad' }), null);
  for (const body of [null, [], 'invalid']) assert.throws(() => emailVerificationConfirmationToken(body), AuthInputError);
});

test('password recovery confirmation validates token format before validating the new password', () => {
  const token = 'b'.repeat(64);
  assert.deepEqual(recoveryConfirmationInput({ token, newPassword: 'abcdef' }), { token, password: 'abcdef' });
  assert.equal(recoveryConfirmationInput({ token: 'bad', newPassword: 'x' }), null);
  assert.throws(() => recoveryConfirmationInput({ token, newPassword: 'short' }), AuthInputError);
  for (const body of [null, [], 'invalid']) assert.throws(() => recoveryConfirmationInput(body), AuthInputError);
});
