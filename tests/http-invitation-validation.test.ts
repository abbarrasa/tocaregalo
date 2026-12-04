import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthInputError } from '../src/domain/authentication.ts';
import { invitationPageInput } from '../src/adapters/http/validation/invitations.ts';

test('invitation page parser preserves defaults, maximum size and normalized email cursors', () => {
  assert.deepEqual(invitationPageInput(null, null), { limit: 20, cursor: null });
  assert.deepEqual(invitationPageInput('50', ' A@EXAMPLE.TEST '), { limit: 50, cursor: 'a@example.test' });
});

test('invitation page parser rejects invalid bounds, cursors and email identities', () => {
  for (const size of ['0', '51', '1.5', '01']) {
    assert.throws(() => invitationPageInput(size, null), AuthInputError);
  }
  for (const cursor of ['', 'invalid', 'x'.repeat(513), 'not-an-email']) {
    assert.throws(() => invitationPageInput(null, cursor), AuthInputError);
  }
});
