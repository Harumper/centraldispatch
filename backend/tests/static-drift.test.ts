// SPDX-License-Identifier: AGPL-3.0-or-later
/** B4 — static-config drift: creation labels vs desired state, legacy mtime fallback, credential fingerprint. */
import { describe, it, expect } from '@jest/globals';
import { evaluateStaticDrift, envFingerprint, hashText, STATIC_HASH_LABEL, ENV_FINGERPRINT_LABEL } from '../src/services/traefik/staticDrift.js';

const master = { role: 'MASTER', parentId: null };
const child = { role: 'DISPATCHER', parentId: 'm' };
const cred = (updatedAt: string) => ({ id: 'k1', endpoint: 'ovh-eu', appKey: 'SECRET-APP-KEY', appSecret: 'SECRET-APP-SECRET', consumerKey: 'SECRET-CONSUMER', updatedAt: new Date(updatedAt) } as never);

describe('envFingerprint', () => {
  it('emitter + DNS-01 + credential → id:updatedAt (rotation changes it); otherwise "none"; never the secret', () => {
    const f1 = envFingerprint({ globalSettings: { acmeChallengeType: 'DNS' }, ovhCredential: cred('2026-09-01T00:00:00Z') }, master);
    expect(f1).toBe(hashText('k1:2026-09-01T00:00:00.000Z'));
    expect(envFingerprint({ globalSettings: { acmeChallengeType: 'DNS' }, ovhCredential: cred('2026-09-20T00:00:00Z') }, master)).not.toBe(f1);
    expect(envFingerprint({ globalSettings: { acmeChallengeType: 'HTTP' }, ovhCredential: cred('2026-09-01T00:00:00Z') }, master)).toBe(hashText('none'));
    expect(envFingerprint({ globalSettings: { acmeChallengeType: 'DNS' }, ovhCredential: cred('2026-09-01T00:00:00Z') }, child)).toBe(hashText('none'));
    expect(envFingerprint({ globalSettings: { acmeChallengeType: 'DNS' }, ovhCredential: null }, master)).toBe(hashText('none'));
    expect(f1).not.toMatch(/SECRET/); // a sha256 hex string, never the secret values
  });
});

describe('evaluateStaticDrift', () => {
  const labels = { [STATIC_HASH_LABEL]: hashText('static-v1'), [ENV_FINGERPRINT_LABEL]: hashText('k1:t1') };
  const base = { labels, desiredStaticHash: hashText('static-v1'), desiredEnvFingerprint: hashText('k1:t1'), startedAt: '2026-09-26T10:00:00Z', traefikYmlMtime: new Date('2026-09-26T09:00:00Z') };

  it('labels present and matching → no recreate', () => {
    expect(evaluateStaticDrift(base)).toEqual({ recreateRequired: false, reasons: [], detectedBy: 'labels' });
  });
  it('static content changed → static-config; credential rotated → credential-env; both listed', () => {
    expect(evaluateStaticDrift({ ...base, desiredStaticHash: hashText('static-v2') })).toMatchObject({ recreateRequired: true, reasons: ['static-config'] });
    expect(evaluateStaticDrift({ ...base, desiredEnvFingerprint: hashText('k2:t9') })).toMatchObject({ recreateRequired: true, reasons: ['credential-env'] });
    expect(evaluateStaticDrift({ ...base, desiredStaticHash: hashText('x'), desiredEnvFingerprint: hashText('y') }).reasons).toEqual(['static-config', 'credential-env']);
  });
  it('a dynamic-only apply (traefik.yml unchanged) never flags anything', () => {
    // same static hash, same credential — exactly what a route change produces
    expect(evaluateStaticDrift(base).recreateRequired).toBe(false);
  });
  it('legacy container without labels: generated file newer than the start → required (mtime); older → not; nothing readable → null', () => {
    expect(evaluateStaticDrift({ ...base, labels: {}, traefikYmlMtime: new Date('2026-09-26T11:00:00Z') })).toEqual({ recreateRequired: true, reasons: ['static-config'], detectedBy: 'mtime' });
    expect(evaluateStaticDrift({ ...base, labels: undefined })).toEqual({ recreateRequired: false, reasons: [], detectedBy: 'mtime' });
    expect(evaluateStaticDrift({ ...base, labels: null, traefikYmlMtime: null })).toEqual({ recreateRequired: null, reasons: [], detectedBy: null });
  });
});
