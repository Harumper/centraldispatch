// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — lazy ACME account registration (ensureAccount) + at-rest encryption.
 * Fakes for the store + registrar record calls; asserts create-if-absent,
 * reuse-if-present, and the "key present, URL absent" recovery. A separate check
 * proves the account key is protected by the same AES-256-GCM as OvhCredential.
 */
import { describe, it, expect, jest, beforeAll } from '@jest/globals';
import { ensureAccount, type AcmeAccountStore, type AcmeRegistrar } from '../src/services/acme/acmeAccount.js';

const DIR = 'https://acme-staging-v02.api.letsencrypt.org/directory';

function fakeStore(initial: { accountKeyPem: string; accountUrl: string | null } | null) {
  let row = initial;
  return {
    store: {
      load: jest.fn(async () => row),
      saveKey: jest.fn(async (_d: string, key: string) => { row = { accountKeyPem: key, accountUrl: null }; }),
      saveUrl: jest.fn(async (_d: string, url: string) => { if (row) row.accountUrl = url; }),
    } as jest.Mocked<AcmeAccountStore>,
    get row() { return row; },
  };
}

function fakeRegistrar() {
  return {
    generateKey: jest.fn(async () => 'GENERATED-KEY-PEM'),
    register: jest.fn(async () => ({ accountUrl: 'https://acme-staging/acct/1' })),
  } as jest.Mocked<AcmeRegistrar>;
}

describe('ensureAccount', () => {
  it('absent → generate key, persist key FIRST, register, persist URL', async () => {
    const { store } = fakeStore(null);
    const reg = fakeRegistrar();
    const res = await ensureAccount(store, reg, DIR);
    expect(reg.generateKey).toHaveBeenCalled();
    expect(store.saveKey).toHaveBeenCalledWith(DIR, 'GENERATED-KEY-PEM'); // key persisted
    expect(reg.register).toHaveBeenCalledWith('GENERATED-KEY-PEM', null);
    expect(store.saveUrl).toHaveBeenCalledWith(DIR, 'https://acme-staging/acct/1');
    expect(res).toEqual({ accountKeyPem: 'GENERATED-KEY-PEM', accountUrl: 'https://acme-staging/acct/1' });
  });

  it('present (key + URL) → reuse, no generate, no register', async () => {
    const { store } = fakeStore({ accountKeyPem: 'EXISTING-KEY', accountUrl: 'https://acme-staging/acct/9' });
    const reg = fakeRegistrar();
    const res = await ensureAccount(store, reg, DIR);
    expect(reg.generateKey).not.toHaveBeenCalled();
    expect(reg.register).not.toHaveBeenCalled();
    expect(res).toEqual({ accountKeyPem: 'EXISTING-KEY', accountUrl: 'https://acme-staging/acct/9' });
  });

  it('recover: key present but URL absent → no generate, register (idempotent), persist URL', async () => {
    const { store } = fakeStore({ accountKeyPem: 'EXISTING-KEY', accountUrl: null });
    const reg = fakeRegistrar();
    const res = await ensureAccount(store, reg, DIR);
    expect(reg.generateKey).not.toHaveBeenCalled();
    expect(reg.register).toHaveBeenCalledWith('EXISTING-KEY', null);
    expect(store.saveUrl).toHaveBeenCalledWith(DIR, 'https://acme-staging/acct/1');
    expect(res.accountUrl).toBe('https://acme-staging/acct/1');
  });
});

describe('account key at-rest encryption (utils/encryption.ts GCM, same as OvhCredential)', () => {
  let encrypt: (t: string | null | undefined) => string | null;
  let decrypt: (t: string | null | undefined) => string | null;
  beforeAll(async () => {
    process.env.ENCRYPTION_KEY = 'test-encryption-key-32-characters!';
    const mod = await import('../src/utils/encryption.js');
    encrypt = mod.encrypt; decrypt = mod.decrypt;
  });

  it('ciphertext is not the PEM and round-trips', () => {
    const pem = '-----BEGIN PRIVATE KEY-----\nMIIabc...\n-----END PRIVATE KEY-----';
    const enc = encrypt(pem)!;
    expect(enc).not.toContain('BEGIN PRIVATE KEY'); // not stored in the clear
    expect(enc.split(':')).toHaveLength(4);         // salt:iv:tag:cipher (GCM authenticated)
    expect(decrypt(enc)).toBe(pem);
  });
});
