import assert from 'node:assert/strict';
import test from 'node:test';
import { noStoreJson, strictNoStoreJson } from '../src/adapters/http/presenters/json-response.ts';

test('no-store JSON presenter preserves status, JSON body and additional headers', async () => {
  const response = noStoreJson({ error: 'Forbidden' }, 403, { Allow: 'POST' });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Allow'), 'POST');
  assert.match(response.headers.get('Content-Type') ?? '', /application\/json/);
  assert.deepEqual(await response.json(), { error: 'Forbidden' });
});

test('no-store JSON presenter preserves caller Cache-Control precedence where routes allowed overrides', () => {
  assert.equal(noStoreJson({}, 200, { 'Cache-Control': 'private' }).headers.get('Cache-Control'), 'private');
});

test('strict no-store JSON presenter forces no-store over caller headers', () => {
  assert.equal(strictNoStoreJson({}, 200, { 'Cache-Control': 'private' }).headers.get('Cache-Control'), 'no-store');
});
