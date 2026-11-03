// SPDX-License-Identifier: AGPL-3.0-or-later
/** « Redundant · covered » — the pure predicate: a FAILING row relabelled only with a healthy covering certificate shown served; never a real failure masked. */
import { describe, it, expect } from 'vitest';
import { nameCovered, redundantCover, redundantRows, servedFilesOf } from './certRedundancy';
import { aCert } from '../pages/certificates/certTestData';
import type { CertManagerStatus } from '../services/certManagerApi';

const dom = { id: 'd1', name: 'shop.example.net' };
const bare = aCert({ id: 'bare', names: ['shop.example.net'], nameKey: 'shop.example.net', state: 'FAILING', renewFailures: 3, lastError: 'DNS problem', fingerprint: '11:22', cran: { kind: 'MASTER', wish: 'MASTER', active: 'MASTER', handover: false, domain: dom } });
const wild = aCert({ id: 'wild', names: ['*.example.net', 'example.net'], nameKey: '*.example.net,example.net', fingerprint: 'ABCDEF0123456789', cran: { kind: 'MASTER', wish: 'MASTER', active: 'MASTER', handover: false, domain: null } });
const served = ['shop-ABCDEF012345.crt'];
const ctx = (over: Partial<Parameters<typeof redundantCover>[1]> = {}) => ({ all: [bare, wild], servedFiles: served, domainCheck: () => null, ...over });

describe('certRedundancy', () => {
  it('a bare name covered by a served healthy wildcard → redundant, proof « exact » (the Masters\' files carry its fingerprint)', () => {
    expect(redundantCover(bare, ctx())).toEqual({ covering: wild, proof: 'exact' });
  });
  it('no file known (Traefik\'s own ACME) but the domain\'s live check is healthy → proof « domainCheck »; unhealthy or unknown → its real state', () => {
    expect(redundantCover(bare, ctx({ servedFiles: null, domainCheck: () => 'OK' }))?.proof).toBe('domainCheck');
    expect(redundantCover(bare, ctx({ servedFiles: null, domainCheck: () => 'EXPIRING' }))?.proof).toBe('domainCheck');
    for (const check of [null, 'ERROR', 'DEFAULT_CERT', 'STAGING', 'UNREACHABLE'] as const) expect(redundantCover(bare, ctx({ servedFiles: null, domainCheck: () => check }))).toBeNull();
    expect(redundantCover(bare, ctx({ servedFiles: ['other-000000000000.crt'] }))).toBeNull(); // files known, the wildcard not in them, no live check
  });
  it('an uncovered failing row keeps « failing »; a covering certificate itself failing or expired covers nothing', () => {
    expect(redundantCover(aCert({ ...bare, names: ['other.test'] }), ctx())).toBeNull();
    for (const state of ['FAILING', 'EXPIRED'] as const) expect(redundantCover(bare, ctx({ all: [bare, { ...wild, state }] }))).toBeNull();
  });
  it('only a FAILING row; the covering one must share owner and directory, and cover EVERY name', () => {
    expect(redundantCover({ ...bare, state: 'EXPIRED' }, ctx())).toBeNull();
    expect(redundantCover(bare, ctx({ all: [bare, { ...wild, owner: { kind: 'DISPATCHER', consumerId: 'k1', name: 'web' } }] }))).toBeNull();
    expect(redundantCover(bare, ctx({ all: [bare, { ...wild, directory: 'https://acme-staging-v02.api.letsencrypt.org/directory' }] }))).toBeNull();
    expect(redundantCover({ ...bare, names: ['shop.example.net', 'a.b.example.net'] }, ctx())).toBeNull();
    expect([...redundantRows(ctx()).keys()]).toEqual(['bare']);
  });
  it('coverage is one label deep; served files are the flat list of the Masters\' known ones', () => {
    expect(nameCovered(['*.example.net'], 'X.example.net')).toBe(true);
    expect(nameCovered(['*.example.net'], 'example.net')).toBe(false);
    expect(nameCovered(['*.example.net'], 'a.b.example.net')).toBe(false);
    expect(servedFilesOf({ state: { summary: { servedByMaster: { m1: ['a.crt'], m2: null, m3: ['b.crt'] } } } } as unknown as CertManagerStatus)).toEqual(['a.crt', 'b.crt']);
    expect(servedFilesOf({ state: { summary: { servedByMaster: { m1: null } } } } as unknown as CertManagerStatus)).toBeNull();
    expect(servedFilesOf(undefined)).toBeNull();
  });
});
