// SPDX-License-Identifier: AGPL-3.0-or-later
import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;

export function encrypt(text: string | null | undefined): string | null {
  if (!text) return null;

  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(process.env.ENCRYPTION_KEY!, salt, 32);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const tag = cipher.getAuthTag();

  // Format: salt:iv:tag:encrypted
  return `${salt.toString('hex')}:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted}`;
}

export function decrypt(encryptedData: string | null | undefined): string | null {
  if (!encryptedData) return null;

  const parts = encryptedData.split(':');
  let key: Buffer, iv: Buffer, tag: Buffer, encrypted: string;

  if (parts.length === 4) {
    // New format: salt:iv:tag:encrypted (random salt)
    const salt = Buffer.from(parts[0], 'hex');
    key = crypto.scryptSync(process.env.ENCRYPTION_KEY!, salt, 32);
    iv = Buffer.from(parts[1], 'hex');
    tag = Buffer.from(parts[2], 'hex');
    encrypted = parts[3];
  } else if (parts.length === 3) {
    // Legacy format: iv:tag:encrypted (hardcoded salt)
    key = crypto.scryptSync(process.env.ENCRYPTION_KEY!, 'salt', 32);
    iv = Buffer.from(parts[0], 'hex');
    tag = Buffer.from(parts[1], 'hex');
    encrypted = parts[2];
  } else {
    throw new Error('Invalid encrypted text format');
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);

  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}
