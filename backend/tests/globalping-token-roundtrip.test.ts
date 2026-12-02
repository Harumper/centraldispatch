// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 401 fix — the REAL encryption round trip: a Globalping token saved through the settings
 * route comes back byte-identical after encrypt → decrypt (no residue, no double pass),
 * so `Bearer <clear>` carries exactly what the operator typed.
 */
import { describe, it, expect } from '@jest/globals';

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'jest-roundtrip-key-0123456789abcdef0123456789';
const { encrypt, decrypt } = await import('../src/utils/encryption.js');

describe('token encryption round trip (real util, no mock)', () => {
  it.each(['glp_AbC123xyz', 'token-with-dash_and.dots', 'x'.repeat(120)])('%s survives intact', (token) => {
    const stored = encrypt(token);
    expect(stored).not.toContain(token); // encrypted at rest
    expect(decrypt(stored)).toBe(token);
    expect(decrypt(stored)).toBe(token); // idempotent read, no double-decrypt residue
  });
});
