import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthInputError } from '../src/domain/authentication.ts';
import { recoveryIdentifierInput } from '../src/adapters/http/validation/password-recovery.ts';

test('recovery identifier parser delegates email and configured phone normalization to the domain', () => {
  assert.equal(recoveryIdentifierInput(' Alice@EXAMPLE.TEST '), 'alice@example.test');
  assert.equal(recoveryIdentifierInput('612345678'), '+34612345678');
  assert.equal(recoveryIdentifierInput('612345678', '+55'), '+55612345678');
});

test('recovery identifier parser rejects missing, non-string and invalid identifiers', () => {
  for (const value of [undefined, null, 123, {}, 'invalid']) {
    assert.throws(() => recoveryIdentifierInput(value), AuthInputError);
  }
});
