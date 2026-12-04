import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthBodyError, maxAuthBodyBytes, readAuthBody, readAuthObject } from '../src/adapters/http/validation/auth-body.ts';
import { AuthInputError } from '../src/domain/authentication.ts';

const request = (body: BodyInit | null, headers: HeadersInit = { 'Content-Type': 'application/json' }) =>
  new Request('https://example.test/api', { method: 'POST', headers, body });

test('reads JSON when the content type includes parameters and normalizes its casing', async () => {
  assert.deepEqual(await readAuthBody(request('{"name":"Ada"}', { 'Content-Type': 'Application/JSON; charset=utf-8' })), { name: 'Ada' });
});

test('rejects a non-JSON content type with 415', async () => {
  await assert.rejects(readAuthBody(request('{}', { 'Content-Type': 'text/plain' })), (error: unknown) =>
    error instanceof AuthBodyError && error.status === 415);
});

test('accepts a body exactly at the byte limit and rejects one byte over', async () => {
  const exactLimitJson = `{"x":"${'a'.repeat(maxAuthBodyBytes - 8)}"}`;
  assert.equal(new TextEncoder().encode(exactLimitJson).byteLength, maxAuthBodyBytes);
  assert.deepEqual(await readAuthBody(request(exactLimitJson)), { x: 'a'.repeat(maxAuthBodyBytes - 8) });

  await assert.rejects(readAuthBody(request(' '.repeat(maxAuthBodyBytes + 1))), (error: unknown) =>
    error instanceof AuthBodyError && error.status === 413);
});

test('rejects an oversized declared content length with 413', async () => {
  await assert.rejects(readAuthBody(request('{}', {
    'Content-Type': 'application/json',
    'Content-Length': String(maxAuthBodyBytes + 1),
  })), (error: unknown) => error instanceof AuthBodyError && error.status === 413);
});

test('rejects an empty body with 400', async () => {
  await assert.rejects(readAuthBody(request(null)), (error: unknown) =>
    error instanceof AuthBodyError && error.status === 400);
});

test('rejects malformed JSON and invalid UTF-8 with 400', async () => {
  await assert.rejects(readAuthBody(request('{')), (error: unknown) =>
    error instanceof AuthBodyError && error.status === 400);
  await assert.rejects(readAuthBody(request(Uint8Array.of(0xff))), (error: unknown) =>
    error instanceof AuthBodyError && error.status === 400);
});

test('reads an object body and preserves transport versus JSON-shape errors', async () => {
  assert.deepEqual(await readAuthObject(request('{"token":"abc"}')), { token: 'abc' });
  await assert.rejects(readAuthObject(request('[]')), AuthInputError);
  await assert.rejects(readAuthObject(request('{')), (error: unknown) =>
    error instanceof AuthBodyError && error.status === 400);
});
