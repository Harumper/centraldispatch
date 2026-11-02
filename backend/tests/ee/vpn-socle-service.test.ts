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
import yaml from 'js-yaml';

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
const stack = { node: 'running', relay: 'running' };
const stackUp = jest.fn(async () => { stack.node = 'running'; stack.relay = 'running'; });
const stackDown = jest.fn(async () => { stack.node = 'absent'; stack.relay = 'absent'; });
class StackError extends Error { constructor(public code: string, m: string) { super(m); } }
jest.unstable_mockModule('../../src/ee/vpn/vpnStack.js', () => ({ stackUp, stackDown, stackState: async () => ({ ...stack }), StackError }));
jest.unstable_mockModule('../../src/ee/vpn/hostRoutes.js', () => ({ readHostRoutes: async () => null }));
jest.unstable_mockModule('../../src/ee/vpn/preflight.js', () => ({
  runPreflight: async (cidr: string) => (cidr.startsWith('100.')
    ? { valid: false, problem: 'cgnat', conflicts: [], hostRoutesChecked: false }
    : { valid: true, problem: null, conflicts: [], hostRoutesChecked: false }),
}));

const { default: vpnService, VpnSaveError } = await import('../../src/ee/vpn/vpnService.js');

beforeEach(() => { createCa.mockClear(); signCert.mockClear(); applyConfig.mockClear(); stackUp.mockClear(); stackDown.mockClear(); updates.length = 0; });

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

describe('start-up sync (J4: an upgrade must not keep an older generated config)', () => {
  it('an install whose config.yml predates the phase-2 rule (inbound: []) and has no relay config is brought up to date, Nebula signalled', async () => {
    await vpnService.save({ cidr: '10.88.0.0/16', publicHost: 'vpn.example.test' });
    const cfg = path.join(dir, 'config.yml');
    // what an install generated before J1 had on its volume
    await fs.writeFile(cfg, (await fs.readFile(cfg, 'utf8')).replace(/ {2}inbound:\n(?: {4}.*\n)+/, '  inbound: []\n'));
    await fs.rm(path.join(dir, 'enroll-relay.json'));
    expect(await fs.readFile(cfg, 'utf8')).toContain('inbound: []');
    applyConfig.mockClear();
    expect((await vpnService.syncOnStart()).sort()).toEqual(['config.yml', 'enroll-relay.json']);
    const yml = await fs.readFile(cfg, 'utf8');
    expect(yml).toMatch(/inbound:\n {4}- port: 4243\n {6}proto: tcp\n {6}group: enroll-pending\n/);
    expect(yml).not.toContain('inbound: []');
    // the WRITTEN file, parsed: the phase-2 rule only, never an inbound host:any
    const inbound = (yaml.load(yml.replace(/^#.*\n/, '')) as { firewall: { inbound: Array<Record<string, unknown>> } }).firewall.inbound;
    expect(inbound).toEqual([{ port: 4243, proto: 'tcp', group: 'enroll-pending' }]); // lot R3-bis: no cert broker port
    const relay = JSON.parse(await fs.readFile(path.join(dir, 'enroll-relay.json'), 'utf8'));
    expect(relay).toMatchObject({ listenIp: '10.88.0.1', port: 4243 });
    expect(relay).not.toHaveProperty('broker'); // lot R3-bis
    expect(applyConfig).toHaveBeenCalledTimes(1);
  });
  it('already up to date: nothing written, Nebula NOT signalled (no reload churn on every API restart)', async () => {
    applyConfig.mockClear();
    expect(await vpnService.syncOnStart()).toEqual([]);
    expect(applyConfig).not.toHaveBeenCalled();
  });
  it('only the relay config missing: written, Nebula not signalled (the relay re-reads its file)', async () => {
    await fs.rm(path.join(dir, 'enroll-relay.json'));
    applyConfig.mockClear();
    expect(await vpnService.syncOnStart()).toEqual(['enroll-relay.json']);
    expect(applyConfig).not.toHaveBeenCalled();
  });
});

describe('J5: the VPN service (node + relay containers) follows the Settings switch', () => {
  it('first activation (save) turns the service on and brings the stack up AFTER writing the node files', async () => {
    row = { id: 'vpn', cidr: '10.88.0.0/16', publicHost: null }; stack.node = 'absent'; stack.relay = 'absent';
    await fs.rm(path.join(dir, 'config.yml'), { force: true });
    stackUp.mockImplementationOnce(async () => {
      expect(await fs.readFile(path.join(dir, 'config.yml'), 'utf8')).toContain('group: enroll-pending'); // files first: no config-less node
      stack.node = 'running'; stack.relay = 'running';
    });
    const view = await vpnService.save({ cidr: '10.88.0.0/16', publicHost: 'vpn.example.test' });
    expect(stackUp).toHaveBeenCalledTimes(1);
    expect(view).toMatchObject({ serviceEnabled: true, container: 'running', relay: 'running', stackError: null });
  });
  it('stop: both containers removed, the setting remembers it; a reload then never restarts them', async () => {
    const view = await vpnService.stop();
    expect(stackDown).toHaveBeenCalledTimes(1);
    expect(view).toMatchObject({ serviceEnabled: false, container: 'absent', relay: 'absent' });
    await vpnService.reload();
    expect(stackUp).not.toHaveBeenCalled();
    expect(applyConfig).not.toHaveBeenCalled();
  });
  it('API start-up with the service OFF: containers removed if any (compose leftovers), never started', async () => {
    stack.node = 'running'; stack.relay = 'stopped';
    await vpnService.syncOnStart();
    expect(stackUp).not.toHaveBeenCalled();
    expect(stackDown).toHaveBeenCalledTimes(1);
  });
  it('start: files then stack; on failure nothing half-started is left, the switch stays off and the error is shown', async () => {
    stackUp.mockRejectedValueOnce(new StackError('DOCKER', 'pull access denied for nebulaoss/nebula'));
    await expect(vpnService.start()).rejects.toThrow('pull access denied');
    expect(stackDown).toHaveBeenCalledTimes(1); // the partial stack is cleaned up
    const view = await vpnService.getView();
    expect(view).toMatchObject({ serviceEnabled: false, stackError: 'pull access denied for nebulaoss/nebula' });
    const ok = await vpnService.start();
    expect(ok).toMatchObject({ serviceEnabled: true, container: 'running', relay: 'running', stackError: null });
  });
  it('API start-up with the service ON but the containers gone → brought back up (reconciled)', async () => {
    stack.node = 'absent'; stack.relay = 'absent';
    await vpnService.syncOnStart();
    expect(stackUp).toHaveBeenCalledTimes(1);
    expect(stack).toEqual({ node: 'running', relay: 'running' });
  });
  it('start refused before the VPN is activated (no CA, no node)', async () => {
    const saved = row; row = { id: 'vpn', cidr: '10.88.0.0/16', publicHost: null };
    await expect(vpnService.start()).rejects.toMatchObject({ code: 'VPN_NOT_READY' });
    expect(stackUp).not.toHaveBeenCalled();
    row = saved;
  });
});
