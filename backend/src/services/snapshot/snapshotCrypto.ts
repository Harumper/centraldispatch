// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * AES-256-GCM encryption for snapshot `data.json`.
 *
 * Required for level=full (which carries users, credentials, certificate
 * private keys, and raw Traefik configs). The manifest stays in cleartext so
 * listings keep working; only the payload is encrypted.
 *
 * Key derivation: scrypt(ENCRYPTION_KEY, salt) → 32 bytes. A fresh random
 * 16-byte salt and 12-byte IV are generated per snapshot.
 */
import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const SALT_LEN = 16;
const IV_LEN = 12;
const KEY_LEN = 32;

export interface EncryptedPayload {
  ciphertext: Buffer;
  salt: string;     // hex
  iv: string;       // hex
  authTag: string;  // hex
}

function requireKey(): string {
  const key = process.env.ENCRYPTION_KEY;
  if (!key) throw new Error('ENCRYPTION_KEY is required for full-level snapshots');
  return key;
}

export function encryptSnapshotData(plaintext: string): EncryptedPayload {
  const masterKey = requireKey();
  const salt = crypto.randomBytes(SALT_LEN);
  const iv = crypto.randomBytes(IV_LEN);
  const key = crypto.scryptSync(masterKey, salt, KEY_LEN);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext,
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
  };
}

export function decryptSnapshotData(
  ciphertext: Buffer,
  meta: { salt: string; iv: string; authTag: string }
): string {
  const masterKey = requireKey();
  const salt = Buffer.from(meta.salt, 'hex');
  const iv = Buffer.from(meta.iv, 'hex');
  const authTag = Buffer.from(meta.authTag, 'hex');
  const key = crypto.scryptSync(masterKey, salt, KEY_LEN);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf-8');
}
