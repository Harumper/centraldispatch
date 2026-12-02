// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 1 lot 1 — WAF image pinned by digest, and an update RECREATES the WAF.
 *
 * Before: floating tag `nginx-alpine`, pulled only when absent, and the CI ran
 * `docker restart` — which never changes a container's image: the CRS could
 * not update. Now: one digest pin (wafImage.ts), the redeploy pulls the target
 * BEFORE tearing anything down, then stop → remove → create (never restart),
 * and the status says which image runs vs the target.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import os from 'os';
import path from 'path';

const calls: string[] = [];
const created: Array<Record<string, unknown>> = [];
let imagePresent = false;
let pullFails = false;
const existing = {
  inspect: async () => ({ Config: { Image: 'ghcr.io/harumper/centraldispatch/waf:latest' } }),
  stop: async () => { calls.push('stop'); },
  remove: async () => { calls.push('remove'); },
  restart: async () => { calls.push('restart'); },
};
const fakeDocker = {
  getImage: () => ({ inspect: async () => { if (!imagePresent) throw Object.assign(new Error('no such image'), { statusCode: 404 }); return {}; } }),
  pull: (ref: string, cb: (e: Error | null, s: unknown) => void) => {
    calls.push(`pull ${ref}`);
    if (pullFails) return cb(new Error('registry unreachable'), null);
    imagePresent = true; cb(null, {});
  },
  modem: { followProgress: (_s: unknown, done: (e: Error | null) => void) => done(null) },
  getContainer: () => existing,
  createContainer: async (cfg: Record<string, unknown>) => {
    calls.push('create'); created.push(cfg);
    return { id: 'w1', start: async () => { calls.push('start'); } };
  },
};
jest.unstable_mockModule('dockerode', () => ({ default: jest.fn(() => fakeDocker) }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: fakeDocker,
  CONFIG_BASE_PATH: path.join(os.tmpdir(), `waf-image-test-${process.pid}`), HOST_CONFIG_PATH: '/data', HOST_CERTS_PATH: '/certs', TRAEFIK_IMAGE: 'traefik:test',
  controlNetworkName: (n: string) => `cd-ctrl-${n}`,
}));
const dispatcher = {
  id: 'd1', name: 'beta', role: 'DISPATCHER', parentId: null, containerName: 'traefik-beta', wafEnabled: true,
  wafContainerName: 'waf-beta', wafMode: 'DETECT', wafLevel: 'LOW', wafPort: 8080, wafExclusions: [], entryPoints: [{ routingMode: 'HTTP', port: 80 }],
  domains: [{ name: 'app.example.test', wafEnabled: true, wafMode: 'DETECT', wafLevel: 'LOW', wafExclusions: [] }], // brique 4
};
jest.unstable_mockModule('../src/config/database.js', () => ({
  default: {
    traefikInstance: { findUnique: async () => dispatcher, update: async () => dispatcher },
    domain: { findMany: async () => [] },
  },
}));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => ({ applied: true }) } }));

const { WAF_IMAGE_PIN, wafImageTarget, wafImageState, digestOf } = await import('../src/services/waf/wafImage.js');
const { deploy } = await import('../src/services/waf/wafContainerOps.js');

const PINNED_REF = `${WAF_IMAGE_PIN.repository}@${WAF_IMAGE_PIN.digest}`;

describe('WAF image pin', () => {
  it('the default is the upstream OWASP image pinned by digest — no floating tag', () => {
    const t = wafImageTarget(undefined);
    expect(t.ref).toBe(PINNED_REF);
    expect(t.digest).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(t).toMatchObject({ source: 'pinned', crsVersion: '4.30.0', modsecVersion: '3.0.17', imageDate: '2026-10-05' });
    expect(t.ref).not.toMatch(/:latest|nginx-alpine$/);
  });

  it('a tag-only WAF_IMAGE override is ignored (it would bring back the floating image)', () => {
    expect(wafImageTarget('ghcr.io/harumper/centraldispatch/waf:latest').ref).toBe(PINNED_REF);
  });

  it('a digest-pinned override is honoured, tag stripped for dockerode, versions not vouched for', () => {
    const d = `sha256:${'a'.repeat(64)}`;
    expect(wafImageTarget(`registry.local:5000/mirror/crs:4.30@${d}`)).toMatchObject({
      ref: `registry.local:5000/mirror/crs@${d}`, digest: d, source: 'override', crsVersion: null, modsecVersion: null,
    });
  });

  it('up to date only when the running container provably runs the target digest', () => {
    expect(wafImageState('ghcr.io/harumper/centraldispatch/waf:latest').upToDate).toBe(false);
    expect(wafImageState(null).upToDate).toBe(false);
    expect(wafImageState(PINNED_REF).upToDate).toBe(true);
    expect(digestOf('owasp/modsecurity-crs:nginx-alpine')).toBeNull();
  });
});

describe('WAF update = recreate on the pinned digest', () => {
  beforeEach(() => { calls.length = 0; created.length = 0; imagePresent = false; pullFails = false; });

  it('pulls the target FIRST, then stop → remove → create → start — never restart', async () => {
    const res = await deploy('d1');
    expect(res.success).toBe(true);
    expect(calls).toEqual([`pull ${PINNED_REF}`, 'stop', 'remove', 'create', 'start']);
    expect(calls).not.toContain('restart');
    expect(created[0].Image).toBe(PINNED_REF);
  });

  it('an image already present (same digest) is not pulled again — still a recreate', async () => {
    imagePresent = true;
    await deploy('d1');
    expect(calls).toEqual(['stop', 'remove', 'create', 'start']);
  });

  it('a failed pull leaves the running WAF untouched (no window with a dead WAF)', async () => {
    pullFails = true;
    await expect(deploy('d1')).rejects.toThrow(/registry unreachable/);
    expect(calls).toEqual([`pull ${PINNED_REF}`]);
  });
});
