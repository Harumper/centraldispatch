import { describe, it, expect } from '@jest/globals';
import { hashPassword, verifyPassword } from '../src/services/emergencyAccess.js';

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
