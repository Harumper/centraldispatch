// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Password hashing and strength rules shared by every local credential
 * (emergency account today, local user accounts next).
 *
 * Hashing: scrypt (Node built-in, no native module), stored as `salt:hash`
 * with a 16-byte random salt and a 64-byte key, both hex. The format is
 * byte-for-byte the one the emergency account has always used, so existing
 * hashes keep verifying.
 *
 * Strength (NIST SP 800-63B): a minimum length, no composition rules, and a
 * blocklist of commonly used / context-specific passwords.
 */

import crypto from 'crypto';

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 256;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const verify = crypto.scryptSync(password, salt, 64).toString('hex');
  const expected = Buffer.from(hash, 'hex');
  const actual = Buffer.from(verify, 'hex');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Commonly used passwords that clear the 12-character bar. Shorter entries
 * are pointless (length alone rejects them). Compared after lower-casing.
 */
const BLOCKLIST = new Set([
  'password1234', 'password12345', 'password123456', 'password1234567', 'password12345678',
  'passw0rd1234', 'p@ssw0rd1234', 'passwordpassword', 'password2024', 'password2025', 'password2026',
  'administrator', 'administrator1', 'adminadmin12', 'adminadmin123', 'admin1234567', 'admin12345678',
  'qwertyuiopas', 'qwertyuiopasd', 'qwertyuiopasdf', 'qwertyuiop12', 'qwertyuiop123', 'qwerty123456',
  'qwerty1234567', 'qwertyqwerty', 'asdfghjkl123', 'zxcvbnm12345', '1q2w3e4r5t6y', '1qaz2wsx3edc',
  '123456789012', '1234567890123', '12345678901234', '123456789abc', '1234567890ab', '0123456789ab',
  'abcdefghijkl', 'abcdefghijklm', 'abcdef123456', 'abc123abc123', 'aaaaaaaaaaaa',
  'iloveyou1234', 'iloveyou12345', 'letmein12345', 'letmeinletmein', 'welcome12345', 'welcome123456',
  'changeme1234', 'changeme12345', 'changemenow1', 'trustno1trustno1', 'superman1234', 'football1234',
  'baseball1234', 'monkey123456', 'dragon123456', 'sunshine1234', 'princess1234', 'starwars1234',
  'whatever1234', 'computer1234', 'internet1234', 'security1234', 'master123456', 'michael12345',
  'jennifer1234', 'password!1234', 'passwordisbad', 'mypassword12', 'mypassword123', 'secretsecret',
  'secret123456', 'default12345', 'defaultpassword',
  // Context-specific
  'centraldispatch', 'centraldispatch1', 'centraldispatch123', 'traefikmanager', 'traefikmanager1',
  'traefik12345', 'traefik123456', 'reverseproxy', 'reverseproxy1', 'emergency1234', 'emergencyaccess',
  'keycloak1234', 'keycloak12345',
]);

/** Dictionary words that make a password weak when they carry the whole thing (plus digits/symbols). */
const CORE_WORDS = ['password', 'passw0rd', 'qwerty', 'admin', 'administrator', 'letmein', 'welcome', 'iloveyou',
  'changeme', 'centraldispatch', 'traefik', 'secret', 'default', 'emergency'];

/** "123456789012", "abcdefghijkl", "zyxwvutsrqpo": every char one step from the previous. */
function isSequential(value: string): boolean {
  if (value.length < 2) return false;
  const step = value.charCodeAt(1) - value.charCodeAt(0);
  if (Math.abs(step) !== 1) return false;
  for (let i = 1; i < value.length; i++) {
    if (value.charCodeAt(i) - value.charCodeAt(i - 1) !== step) return false;
  }
  return true;
}

/**
 * True when the password is too short or obviously guessable. No composition
 * rule: a long passphrase of plain words is accepted.
 */
export function isWeakPassword(password: string): boolean {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) return true;
  const lower = password.toLowerCase();
  if (BLOCKLIST.has(lower)) return true;
  if (/^(.)\1+$/.test(lower)) return true;                       // one repeated character
  if (isSequential(lower)) return true;                           // "123456789012", "abcdefghijkl"
  const letters = lower.replace(/[^a-z]/g, '');
  if (letters.length > 0 && CORE_WORDS.includes(letters)) return true; // "password2024!", "admin-1234567"
  return false;
}

/** Human-readable rejection reason, or null when the password is acceptable. */
export function passwordRejection(password: string): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) return `Password must be at most ${MAX_PASSWORD_LENGTH} characters`;
  if (isWeakPassword(password)) return 'Password is too common or predictable — choose a longer, less guessable one';
  return null;
}
