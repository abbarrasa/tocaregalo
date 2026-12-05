import assert from 'node:assert/strict';
import test from 'node:test';
import { protectionForKey, unusedRecipientProtection } from './helpers/recipient-protection.ts';
import { secureRandomIndex } from '../src/adapters/infrastructure/crypto/secure-random-index.ts';
import { EventLifecycleService, type EventLifecycleStore } from '../src/application/event-lifecycle-service.ts';
import { drawState, type EventSnapshot } from '../src/domain/event-lifecycle.ts';
import { decryptRecipient } from '../src/adapters/infrastructure/crypto/web-crypto-recipient-protection.ts';
import { loadRecipientKey, RecipientKeyUnavailable } from '../src/adapters/infrastructure/crypto/recipient-key.ts';
import { UuidGenerator } from '../src/adapters/infrastructure/runtime/uuid-generator.ts';
import { EventRedrawIncompleteError } from '../src/application/errors/event-redraw-errors.ts';

const snapshot: EventSnapshot = { eventId: 'event', groupId: 'group', revision: 1,
  closedAtMs: null, closureAtMs: null, currentDrawId: null, drawRevision: null, memberIds: ['owner', 'a', 'b'] };

test('draw state hides stale assignments and keeps closed snapshots independent of current membership', () => {
  assert.equal(drawState(snapshot).status, 'pending');
  const ready = { ...snapshot, currentDrawId: 'draw', drawRevision: 1 };
  assert.equal(drawState(ready).drawId, 'draw');
  assert.equal(drawState({ ...ready, revision: 2 }).drawId, null);
  assert.deepEqual(drawState({ ...ready, revision: 2, closedAtMs: 100 }), {
    eventId: 'event', drawId: 'draw', status: 'closed', closedAtMs: 100,
  });
});

test('lifecycle encrypts a complete permutation, retries stale publication and bounds contention', async () => {
  const key = {
    id: 'synthetic', cipher: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    index: await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
  };
  let writes = 0;
  const drawIds: string[] = [];
  const store: EventLifecycleStore = {
    async snapshot() { return snapshot; },
    async publish(value, actor, drawId, assignments, now, close) {
      drawIds.push(drawId);
      assert.equal(actor, 'owner'); assert.equal(now, 1000); assert.equal(close, false);
      assert.deepEqual(assignments.map(a => a.giverId), value.memberIds);
      const recipients = [];
      for (const assignment of assignments) {
        const recipient = await decryptRecipient(new Map([[key.id, key]]),
          { drawId, giverId: assignment.giverId }, assignment.envelope);
        assert.notEqual(recipient, assignment.giverId); recipients.push(recipient);
      }
      assert.deepEqual(new Set(recipients), new Set(snapshot.memberIds));
      return ++writes === 2;
    },
    async close() { assert.fail('No close expected'); },
    async pendingRedraws() { return []; },
  };
  const service = new EventLifecycleService(store, protectionForKey(key), secureRandomIndex, new UuidGenerator(), { now: () => 1000 });
  assert.equal((await service.execute('owner', 'event')).kind, 'ok'); assert.equal(writes, 2);
  assert.equal(drawIds.length, 2);
  assert.notEqual(drawIds[0], drawIds[1]);
  assert.ok(drawIds.every(id => /^[a-f0-9-]{36}$/.test(id)));
  writes = 10;
  assert.equal((await service.execute('owner', 'event')).kind, 'conflict'); assert.equal(writes, 13);
});

test('lifecycle refuses missing, closed or undersized events without loading keys', async () => {
  let value: EventSnapshot | null = null;
  const store: EventLifecycleStore = {
    async snapshot() { return value; }, async publish() { assert.fail(); },
    async close() { assert.fail(); }, async pendingRedraws() { return []; },
  };
  const service = new EventLifecycleService(store, unusedRecipientProtection, secureRandomIndex, new UuidGenerator(), { now: () => 1000 });
  assert.equal((await service.execute('owner', 'event')).kind, 'not-found');
  value = { ...snapshot, closedAtMs: 0 };
  assert.equal((await service.execute('owner', 'event', true)).kind, 'closed');
  value = { ...snapshot, memberIds: ['owner', 'a'] };
  assert.equal((await service.execute('owner', 'event', true)).kind, 'insufficient-members');
  value = { ...snapshot, currentDrawId: 'draw', drawRevision: 1 };
  assert.equal((await service.execute('owner', 'event')).kind, 'ok');
});

test('redraw processing reports typed conflict and remaining-work reasons', async t => {
  async function service(publishResult: boolean, hasMore: boolean) {
    let publishCalls = 0;
    const store: EventLifecycleStore = {
      async snapshot() { return snapshot; },
      async publish() { publishCalls++; return publishResult; },
      async close() { assert.fail('Redraw does not close an event'); },
      async pendingRedraws(_groupId, _actorAccountId, afterId) {
        return afterId === null ? ['event'] : hasMore ? ['remaining'] : [];
      },
    };
    const protection = {
      async encrypt() {
        return { keyId: 'test', iv: new Uint8Array(12), ciphertext: new ArrayBuffer(0), recipientIndex: new ArrayBuffer(0) };
      },
      async decrypt() { assert.fail('Redraw does not decrypt assignments'); },
    };
    return { service: new EventLifecycleService(store, protection, secureRandomIndex,
      { generate: () => 'draw-id' }, { now: () => 1000 }), get publishCalls() { return publishCalls; } };
  }

  await t.test('concurrent publication conflict', async () => {
    const fixture = await service(false, false);
    await assert.rejects(fixture.service.redrawAfterRemoval('owner', 'group'), error =>
      error instanceof EventRedrawIncompleteError && error.reason === 'conflict');
    assert.equal(fixture.publishCalls, 3);
  });

  await t.test('more work remains after the bounded page', async () => {
    const fixture = await service(true, true);
    await assert.rejects(fixture.service.redrawAfterRemoval('owner', 'group'), error =>
      error instanceof EventRedrawIncompleteError && error.reason === 'more-pending');
    assert.equal(fixture.publishCalls, 1);
  });
});

test('recipient key configuration fails closed and imports separate nonextractable write keys', async () => {
  for (const settings of [{}, { DRAW_KEY_ID: 'v1', DRAW_CIPHER_KEY_HEX: '01'.repeat(32), DRAW_INDEX_KEY_HEX: '01'.repeat(32) },
    { DRAW_KEY_ID: 'v1', DRAW_CIPHER_KEY_HEX: 'bad', DRAW_INDEX_KEY_HEX: '02'.repeat(32) }]) {
    await assert.rejects(loadRecipientKey(settings), RecipientKeyUnavailable);
  }
  const key = await loadRecipientKey({ DRAW_KEY_ID: 'v1', DRAW_CIPHER_KEY_HEX: '01'.repeat(32), DRAW_INDEX_KEY_HEX: '02'.repeat(32) });
  assert.equal(key.id, 'v1'); assert.equal(key.cipher.extractable, false); assert.equal(key.index.extractable, false);
});
