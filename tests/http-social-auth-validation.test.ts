import assert from 'node:assert/strict';
import test from 'node:test';
import { socialCallbackQueryInput } from '../src/adapters/http/validation/social-auth.ts';

test('social callback query prioritizes provider errors over state and code', () => {
  assert.deepEqual(socialCallbackQueryInput(new URLSearchParams('error=access_denied&state=s&code=c')),
    { kind: 'provider-error' });
});

test('social callback query rejects absent or empty state and code', () => {
  for (const query of ['', 'state=s', 'code=c', 'state=&code=c', 'state=s&code=']) {
    assert.deepEqual(socialCallbackQueryInput(new URLSearchParams(query)), { kind: 'invalid' }, query);
  }
});

test('social callback query preserves first-value behavior for repeated state and code', () => {
  assert.deepEqual(socialCallbackQueryInput(new URLSearchParams('state=first&state=second&code=one&code=two')),
    { kind: 'callback', state: 'first', code: 'one' });
});
