// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, beforeAll } from '@jest/globals';

// Set encryption key before importing the module
beforeAll(() => {
  process.env.ENCRYPTION_KEY = 'test-encryption-key-32-chars!!!';
});

describe('encryption', () => {
  let encrypt: (text: string | null | undefined) => string | null;
  let decrypt: (text: string | null | undefined) => string | null;

  beforeAll(async () => {
    const mod = await import('../src/utils/encryption.js');
    encrypt = mod.encrypt;
    decrypt = mod.decrypt;
  });

  it('returns null for null input', () => {
    expect(encrypt(null)).toBeNull();
    expect(encrypt(undefined)).toBeNull();
    expect(encrypt('')).toBeNull();
  });

  it('returns null when decrypting null input', () => {
    expect(decrypt(null)).toBeNull();
    expect(decrypt(undefined)).toBeNull();
    expect(decrypt('')).toBeNull();
  });

  it('encrypts and decrypts a string correctly', () => {
    const original = 'my-secret-api-key-12345';
    const encrypted = encrypt(original);

    expect(encrypted).not.toBeNull();
    expect(encrypted).not.toBe(original);
    expect(encrypted!.split(':').length).toBe(4); // salt:iv:tag:data

    const decrypted = decrypt(encrypted);
    expect(decrypted).toBe(original);
  });

  it('produces different ciphertext for the same input (random salt)', () => {
    const original = 'same-input';
    const a = encrypt(original);
    const b = encrypt(original);

    expect(a).not.toBe(b); // Random salt means different output
    expect(decrypt(a)).toBe(original);
    expect(decrypt(b)).toBe(original);
  });

  it('handles special characters', () => {
    const original = '!@#$%^&*()_+{}:"<>?éàü日本語';
    const encrypted = encrypt(original);
    expect(decrypt(encrypted)).toBe(original);
  });

  it('handles long strings', () => {
    const original = 'x'.repeat(10000);
    const encrypted = encrypt(original);
    expect(decrypt(encrypted)).toBe(original);
  });

  it('throws on invalid encrypted format', () => {
    expect(() => decrypt('invalid-data')).toThrow('Invalid encrypted text format');
  });
});
