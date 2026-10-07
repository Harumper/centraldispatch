// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN L1 — the socle service: CA created ONCE (5 y), CD node signed (1 y, 10.88.0.1/16,
 * group cd-core), keys stored ENCRYPTED, files written for Nebula (key 0600), container
 * signalled; the CD node is re-signed when the range changes; no key ever in the view.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vpn-test-'));
process.env.VPN_CONFIG_DIR = dir;

let row: Record<string, unknown> = {};
const machines = { live: 0 };
const updates: Array<Record<string, unknown>> = [];
jest.unstable_mockModule('../../src/config/database.js', () => ({ default: {
  vpnSettings: {
    upsert: async () => { if (!row.id) row = { id: 'vpn', cidr: '10.88.0.0/16', publicHost: null }; return row; },
    update: async ({ data }: { data: Record<string, unknown> }) => { updates.push(data); row = { ...row, ...data }; return row; },
  },
  // E1: the suggestion comes from this server's zones, never from a DynHost.
  dynHostConfig: { findFirst: async () => ({ hostname: 'other-domain.test' }) },
  appSettings: { findUnique: async () => ({ acmeDelegationZone: null }) },
  domain: { findMany: async () => [{ name: 'example.test' }] },
  backend: { count: async () => machines.live },
} }));
jest.unstable_mockModule('../../src/utils/encryption.js', () => ({ encrypt: (v: string) => `enc:${v}`, decrypt: (v: string) => v.replace(/^enc:/, '') }));
const createCa = jest.fn(async () => ({ certPem: 'CA-CERT', keyPem: 'CA-PRIVATE-KEY' }));
const signCert = jest.fn(async (i: { address: string }) => ({ certPem: `NODE-CERT ${i.address}`, keyPem: 'NODE-PRIVATE-KEY' }));
jest.unstable_mockModule('../../src/ee/vpn/nebulaCert.js', () => ({
  createCa, signCert, certInfo: async () => ({ fingerprint: 'f', notAfter: new Date('2031-01-01T00:00:00Z') }),
}));
const applyConfig = jest.fn(async () => 'running');
jest.unstable_mockModule('../../src/ee/vpn/vpnContainer.js', () => ({ applyConfig, containerState: async () => 'running' }));
jest.unstable_mockModule('../../src/ee/vpn/hostRoutes.js', () => ({ readHostRoutes: async () => null }));
jest.unstable_mockModule('../../src/ee/vpn/preflight.js', () => ({
  runPreflight: async (cidr: string) => (cidr.startsWith('100.')
    ? { valid: false, problem: 'cgnat', conflicts: [], hostRoutesChecked: false }
    : { valid: true, problem: null, conflicts: [], hostRoutesChecked: false }),
}));

const { default: vpnService, VpnSaveError } = await import('../../src/ee/vpn/vpnService.js');

beforeEach(() => { createCa.mockClear(); signCert.mockClear(); applyConfig.mockClear(); updates.length = 0; });

describe('VPN socle service', () => {
  it('first save: CA (5 y) + CD node (1 y, first address, cd-core), keys encrypted, files written, Nebula signalled', async () => {
    const view = await vpnService.save({ cidr: '10.88.0.0/16', publicHost: 'VPN.example.test' });
    expect(createCa).toHaveBeenCalledWith({ name: 'CentralDispatch VPN CA', duration: '43800h' });
    expect(signCert).toHaveBeenCalledWith(expect.objectContaining({ name: 'cd-core', address: '10.88.0.1/16', groups: ['cd-core'], duration: '8760h' }));
    expect(updates[0]).toMatchObject({ caKeyEnc: 'enc:CA-PRIVATE-KEY', nodeKeyEnc: 'enc:NODE-PRIVATE-KEY', nodeAddress: '10.88.0.1/16' });
    expect(JSON.stringify(updates[0])).not.toMatch(/"(caKey|nodeKey)":/);
    expect(await fs.readFile(path.join(dir, 'config.yml'), 'utf8')).toContain('am_lighthouse: true');
    expect((await fs.stat(path.join(dir, 'node.key'))).mode & 0o777).toBe(0o600);
    expect(applyConfig).toHaveBeenCalledTimes(1);
    expect(view).toMatchObject({ initialized: true, nodeAddress: '10.88.0.1/16', publicHost: 'vpn.example.test', listenPort: 4242, publicPort: 4242 });
  });

  it('same range again: the CA and the CD node are reused (nothing re-generated)', async () => {
    await vpnService.save({ cidr: '10.88.0.0/16', publicHost: null });
    expect(createCa).not.toHaveBeenCalled();
    expect(signCert).not.toHaveBeenCalled();
  });

  it('range change: CA kept, CD node re-signed on the new first address', async () => {
    await vpnService.save({ cidr: '10.77.0.0/16', publicHost: null });
    expect(createCa).not.toHaveBeenCalled();
    expect(signCert).toHaveBeenCalledWith(expect.objectContaining({ address: '10.77.0.1/16' }));
  });

  it('an invalid range is refused and nothing is written', async () => {
    await expect(vpnService.save({ cidr: '100.96.0.0/16', publicHost: null })).rejects.toBeInstanceOf(VpnSaveError);
    expect(updates).toHaveLength(0);
    expect(applyConfig).not.toHaveBeenCalled();
  });

  it('the view never carries key material; suggests a DEDICATED vpn.<zone> endpoint (not the DynHost)', async () => {
    const view = await vpnService.getView();
    expect(JSON.stringify(view)).not.toMatch(/PRIVATE|caKey|nodeKey|CA-CERT/);
    expect(view.suggestedHost).toBe('vpn.example.test'); // a NAME: the port is VPN_PUBLIC_PORT (.env)
    expect(view.suggestionSource).toBe('master');
  });

  it('range LOCKED once a remote backend exists (its machine cert carries the address); same range still saves', async () => {
    machines.live = 1;
    await expect(vpnService.save({ cidr: '10.66.0.0/16', publicHost: null })).rejects.toMatchObject({ code: 'RANGE_LOCKED' });
    await expect(vpnService.save({ cidr: row.cidr as string, publicHost: 'vpn.example.test' })).resolves.toMatchObject({ rangeLocked: true, remoteBackendCount: 1 });
    machines.live = 0;
  });
});
