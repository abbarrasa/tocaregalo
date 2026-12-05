import assert from 'node:assert/strict';
import test from 'node:test';
import { decryptRecipient, encryptRecipient, recipientIndex, WebCryptoRecipientProtection } from '../src/adapters/infrastructure/crypto/web-crypto-recipient-protection.ts';

async function createKey(id: string) {
  const [cipher, index] = await Promise.all([
    crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
  ]);
  return { id, cipher, index };
}

test('recipient encryption authenticates the draw and giver and supports key rotation', async () => {
  const old = await createKey('old');
  const current = await createKey('current');
  const keyring = new Map([[old.id, old], [current.id, current]]);
  const scope = { drawId: 'draw-1', giverId: 'giver-1' };
  const envelope = await encryptRecipient(old, scope, 'recipient-2');
  const repeated = await encryptRecipient(old, scope, 'recipient-2');

  assert.notDeepEqual(envelope.iv, repeated.iv);
  assert.notDeepEqual(envelope.ciphertext, repeated.ciphertext);
  assert.equal(await decryptRecipient(keyring, scope, envelope), 'recipient-2');
  await assert.rejects(decryptRecipient(keyring, { ...scope, giverId: 'giver-2' }, envelope));
  await assert.rejects(decryptRecipient(keyring, { ...scope, drawId: 'draw-2' }, envelope));
  await assert.rejects(decryptRecipient(new Map([[current.id, current]]), scope, envelope));

  const tampered = envelope.ciphertext.slice(0);
  new Uint8Array(tampered)[0] ^= 1;
  await assert.rejects(decryptRecipient(keyring, scope, { ...envelope, ciphertext: tampered }));
});

test('recipient deletion index matches within one draw and differs across draws', async () => {
  const key = await createKey('v1');
  const id = 'recipient-2';
  const scope = { drawId: 'draw-1', giverId: 'giver-1' };
  const envelope = await encryptRecipient(key, scope, id);
  assert.deepEqual(envelope.recipientIndex, await recipientIndex(key, scope.drawId, id));
  assert.notDeepEqual(envelope.recipientIndex, await recipientIndex(key, 'draw-2', id));
  assert.notDeepEqual(envelope.recipientIndex, await recipientIndex(key, scope.drawId, 'recipient-3'));
});

test('recipient protection shares one lazy write-key load across concurrent encryptions', async () => {
  const key = await createKey('current');
  let writeKeyLoads = 0;
  let readKeyLoads = 0;
  const protection = new WebCryptoRecipientProtection(async () => {
    writeKeyLoads++;
    return key;
  }, async () => {
    readKeyLoads++;
    return key;
  });

  const envelopes = await Promise.all(['recipient-1', 'recipient-2', 'recipient-3'].map((recipientId, index) =>
    protection.encrypt({ drawId: 'draw-1', giverId: `giver-${index}` }, recipientId)));

  assert.equal(envelopes.length, 3);
  assert.equal(writeKeyLoads, 1);
  assert.equal(readKeyLoads, 0);
});

test('recipient protection clears a rejected write-key load and retries on a later encryption', async () => {
  const key = await createKey('current');
  let writeKeyLoads = 0;
  const protection = new WebCryptoRecipientProtection(async () => {
    writeKeyLoads++;
    if (writeKeyLoads === 1) throw new Error('Temporary key loading failure');
    return key;
  }, async () => key);

  await assert.rejects(protection.encrypt({ drawId: 'draw-1', giverId: 'giver-1' }, 'recipient-1'),
    /Temporary key loading failure/);
  const firstSuccessful = await protection.encrypt({ drawId: 'draw-1', giverId: 'giver-1' }, 'recipient-1');
  const secondSuccessful = await protection.encrypt({ drawId: 'draw-1', giverId: 'giver-2' }, 'recipient-2');

  assert.equal(firstSuccessful.keyId, 'current');
  assert.equal(secondSuccessful.keyId, 'current');
  assert.equal(writeKeyLoads, 2);
});

test('recipient protection decrypts without loading the write key', async () => {
  const key = await createKey('current');
  const envelope = await encryptRecipient(key, { drawId: 'draw-1', giverId: 'giver-1' }, 'recipient-1');
  let writeKeyLoads = 0;
  let readKeyLoads = 0;
  const protection = new WebCryptoRecipientProtection(async () => {
    writeKeyLoads++;
    return key;
  }, async id => {
    readKeyLoads++;
    assert.equal(id, 'current');
    return key;
  });

  assert.equal(await protection.decrypt({ drawId: 'draw-1', giverId: 'giver-1' }, envelope), 'recipient-1');
  assert.equal(readKeyLoads, 1);
  assert.equal(writeKeyLoads, 0);
});
