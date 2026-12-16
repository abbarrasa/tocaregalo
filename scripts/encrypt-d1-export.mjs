#!/usr/bin/env node

// Encrypt a D1 SQL export with AES-256-GCM before it is uploaded as a workflow
// artifact. D1_BACKUP_ENCRYPTION_KEY must be a base64-encoded random 32-byte key.

import { createCipheriv, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) {
  console.error('Usage: encrypt-d1-export.mjs INPUT.sql OUTPUT.enc');
  process.exit(2);
}

const encodedKey = process.env.D1_BACKUP_ENCRYPTION_KEY;
if (!encodedKey) throw new Error('D1_BACKUP_ENCRYPTION_KEY is required.');
const key = Buffer.from(encodedKey, 'base64');
if (key.length !== 32) {
  throw new Error('D1_BACKUP_ENCRYPTION_KEY must decode to exactly 32 bytes.');
}

const nonce = randomBytes(12);
const cipher = createCipheriv('aes-256-gcm', key, nonce);
const plaintext = await readFile(inputPath);
const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
const authTag = cipher.getAuthTag();

// File format: ASCII magic/version, 12-byte nonce, 16-byte GCM tag, ciphertext.
await writeFile(outputPath, Buffer.concat([Buffer.from('TRD1\x01'), nonce, authTag, ciphertext]), {
  mode: 0o600,
  flag: 'wx',
});
