// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from '@jest/globals';
import { hashPassword, verifyPassword, isWeakPassword, passwordRejection, MIN_PASSWORD_LENGTH } from '../src/utils/password.js';
import * as emergency from '../src/services/emergencyAccess.js';

// Hash produced by the pre-extraction emergencyAccess implementation (scrypt, 16-byte
// salt, 64-byte key, hex salt:hash). Must keep verifying: existing emergency accounts
// depend on it.
const LEGACY_HASH = '00112233445566778899aabbccddeeff:31a4b8fb1f7eed35f8d6a79d947b85b303b73d14565a947fcfb032a4bd1f661ac3300befdab25007453dd2249acf7a91b00b241537ae4b2944120e82fa67968c';

describe('password hashing', () => {
  it('hashes a password to salt:hash format', () => {
    const hashed = hashPassword('my-strong-password-16+');
    expect(hashed).toContain(':');
    const parts = hashed.split(':');
    expect(parts).toHaveLength(2);
    expect(parts[0].length).toBe(32); // 16 bytes hex = 32 chars
    expect(parts[1].length).toBe(128); // 64 bytes hex = 128 chars
  });

  it('produces different hashes for the same password (random salt)', () => {
    const a = hashPassword('same-password-here!!');
    const b = hashPassword('same-password-here!!');
    expect(a).not.toBe(b);
  });

  it('verifies a correct password', () => {
    const password = 'correct-horse-battery-staple';
    const hashed = hashPassword(password);
    expect(verifyPassword(password, hashed)).toBe(true);
  });

  it('rejects an incorrect password', () => {
    const hashed = hashPassword('real-password-12345!');
    expect(verifyPassword('wrong-password-67890!', hashed)).toBe(false);
  });

  it('rejects empty or malformed stored hash', () => {
    expect(verifyPassword('anything', '')).toBe(false);
    expect(verifyPassword('anything', 'no-colon')).toBe(false);
  });

  it('uses timing-safe comparison', () => {
    // verifyPassword uses crypto.timingSafeEqual internally.
    // We can't test timing directly, but we verify it doesn't throw
    // on valid inputs and returns correct boolean.
    const hashed = hashPassword('timing-test-password');
    expect(verifyPassword('timing-test-password', hashed)).toBe(true);
    expect(verifyPassword('timing-test-passwore', hashed)).toBe(false);
  });
});

describe('extraction to utils/password (no regression for the emergency account)', () => {
  it('a hash produced before the extraction still verifies', () => {
    expect(verifyPassword('correct-horse-battery-staple', LEGACY_HASH)).toBe(true);
    expect(verifyPassword('correct-horse-battery-stable', LEGACY_HASH)).toBe(false);
  });
  it('emergencyAccess re-exports the very same functions', () => {
    expect(emergency.hashPassword).toBe(hashPassword);
    expect(emergency.verifyPassword).toBe(verifyPassword);
  });
  it('a stored hash of the wrong length is rejected without throwing', () => {
    expect(verifyPassword('anything', 'abcd:1234')).toBe(false);
  });
});

describe('isWeakPassword (min 12, blocklist, no composition rules)', () => {
  it('rejects anything shorter than the minimum', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12);
    expect(isWeakPassword('Tr0ub4dor&3')).toBe(true);        // 11 chars, "complex" but short
    expect(isWeakPassword('')).toBe(true);
  });
  it('rejects common and context-specific passwords, case-insensitively', () => {
    for (const pw of ['password1234', 'Password12345', 'ADMINISTRATOR', 'qwertyuiopas', 'centraldispatch', 'TraefikManager', 'iloveyou1234']) {
      expect(isWeakPassword(pw)).toBe(true);
    }
  });
  it('rejects repeated, sequential and dictionary-word-plus-digits passwords', () => {
    expect(isWeakPassword('aaaaaaaaaaaa')).toBe(true);
    expect(isWeakPassword('123456789012')).toBe(true);
    expect(isWeakPassword('abcdefghijkl')).toBe(true);
    expect(isWeakPassword('password2024!')).toBe(true);
    expect(isWeakPassword('admin-1234567')).toBe(true);
  });
  it('accepts a long passphrase of plain words and a random string', () => {
    expect(isWeakPassword('correct horse battery staple')).toBe(false);
    expect(isWeakPassword('mauve-teapot-orbit-47')).toBe(false);
    expect(isWeakPassword('x9Qv2#pLm7!zR4')).toBe(false);
  });
  it('passwordRejection explains the refusal and is null when acceptable', () => {
    expect(passwordRejection('short')).toMatch(/at least 12/);
    expect(passwordRejection('password1234')).toMatch(/too common/);
    expect(passwordRejection('a'.repeat(300))).toMatch(/at most 256/);
    expect(passwordRejection('correct horse battery staple')).toBeNull();
  });
});
