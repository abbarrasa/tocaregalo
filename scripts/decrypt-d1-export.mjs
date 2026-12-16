#!/usr/bin/env node

// Decrypt an encrypted production D1 export downloaded from a GitHub Actions
// artifact. D1_BACKUP_ENCRYPTION_KEY must be the same base64 32-byte key used
// by the deployment workflow.

import { createDecipheriv } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) {
  console.error('Usage: decrypt-d1-export.mjs INPUT.enc OUTPUT.sql');
  process.exit(2);
}

const encodedKey = process.env.D1_BACKUP_ENCRYPTION_KEY;
if (!encodedKey) throw new Error('D1_BACKUP_ENCRYPTION_KEY is required.');
const key = Buffer.from(encodedKey, 'base64');
if (key.length !== 32) {
  throw new Error('D1_BACKUP_ENCRYPTION_KEY must decode to exactly 32 bytes.');
}

const encrypted = await readFile(inputPath);
const magic = Buffer.from('TRD1\x01');
if (encrypted.length < magic.length + 12 + 16 || !encrypted.subarray(0, magic.length).equals(magic)) {
  throw new Error('Invalid or unsupported encrypted D1 export.');
}

let offset = magic.length;
const nonce = encrypted.subarray(offset, offset += 12);
const authTag = encrypted.subarray(offset, offset += 16);
const ciphertext = encrypted.subarray(offset);
const decipher = createDecipheriv('aes-256-gcm', key, nonce);
decipher.setAuthTag(authTag);
const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
await writeFile(outputPath, plaintext, { mode: 0o600, flag: 'wx' });
