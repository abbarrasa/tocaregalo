import assert from 'node:assert/strict';
import test from 'node:test';
import { decodePathSegment } from '../src/adapters/http/validation/path-segment.ts';

test('path segment decoder decodes escaped characters and preserves plain and empty segments', () => {
  assert.equal(decodePathSegment('event%2Fid'), 'event/id');
  assert.equal(decodePathSegment('group-id'), 'group-id');
  assert.equal(decodePathSegment(''), '');
});

test('path segment decoder leaves malformed escape sequences as URIError for route-specific mapping', () => {
  assert.throws(() => decodePathSegment('%ZZ'), URIError);
});
