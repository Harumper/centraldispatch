// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Crypto Helpers for Notification Service
// Encrypt/decrypt sensitive channel data
// ===========================================

import crypto from 'crypto';

const ENCRYPTION_KEY: string = (() => {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length < 16) {
    throw new Error('[CryptoHelpers] ENCRYPTION_KEY must be set and at least 16 characters');
  }
  if (key.length < 32) {
    console.warn('[CryptoHelpers] ENCRYPTION_KEY is shorter than 32 characters — recommend 32+ for best entropy');
  }
  return key;
})();

function encrypt(text: string | null | undefined): string | null {
  if (!text) return null;
  const iv: Buffer = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY.padEnd(32).slice(0, 32)), iv);
  let encrypted: string = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}

function decrypt(text: string | null | undefined): string | null {
  if (!text) return null;
  try {
    const parts: string[] = text.split(':');
    if (parts.length !== 2) return text; // Not encrypted
    const iv: Buffer = Buffer.from(parts[0], 'hex');
    const encryptedText: string = parts[1];
    const decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY.padEnd(32).slice(0, 32)), iv);
    let decrypted: string = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    return text; // Return as-is if decryption fails
  }
}

export { encrypt, decrypt };
