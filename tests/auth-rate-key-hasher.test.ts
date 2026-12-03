import assert from 'node:assert/strict';
import test from 'node:test';
import { hashAuthRateKey, WebCryptoAuthRateKeyHasher } from '../src/adapters/infrastructure/crypto/web-crypto-auth-rate-key-hasher.ts';

test('auth rate key hashes preserve the domain-separated SHA-256 format', async () => {
  const expected = '5fd9e2d914fa4a2fd1e4d20e6d4fd772f370ebc9a8067b32113bc4e8e81cd570';
  assert.equal(await hashAuthRateKey('register:ip:127.0.0.1'), expected);
  assert.equal(await new WebCryptoAuthRateKeyHasher().hash('register:ip:127.0.0.1'), expected);
});
