// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN L1 — pure pieces: CIDR arithmetic, host route table parsing, CD node config
 * (lighthouse + relay, interval 10, inbound:[] so a machine can't reach back into CD).
 */
import { describe, it, expect } from '@jest/globals';
import yaml from 'js-yaml';

const { parseCidr, formatCidr, overlaps, cdNodeAddress, vpnRangeProblem } = await import('../../src/ee/vpn/cidr.js');
const { parseRouteTable } = await import('../../src/ee/vpn/hostRoutes.js');
const { buildCdNodeConfig } = await import('../../src/ee/vpn/nebulaConfig.js');
const { parsePrinted } = await import('../../src/ee/vpn/nebulaCert.js');
const { runPreflight } = await import('../../src/ee/vpn/preflight.js');

const c = (s: string) => parseCidr(s)!;

describe('cidr', () => {
  it('parses, normalizes and rejects malformed ranges', () => {
    expect(formatCidr(c('10.88.3.7/16'))).toBe('10.88.0.0/16');
    for (const bad of ['10.88.0.0', '10.88.0.0/33', '300.1.1.1/8', 'abc/16', '10.88.0/16']) expect(parseCidr(bad)).toBeNull();
  });
  it('overlap both ways, disjoint ranges do not', () => {
    expect(overlaps(c('10.88.0.0/16'), c('10.88.5.0/24'))).toBe(true);
    expect(overlaps(c('10.0.0.0/8'), c('10.88.0.0/16'))).toBe(true);
    expect(overlaps(c('10.88.0.0/16'), c('10.0.42.0/24'))).toBe(false);
    expect(overlaps(c('10.88.0.0/16'), c('192.168.0.0/20'))).toBe(false);
  });
  it('CD node = first usable address with the prefix', () => {
    expect(cdNodeAddress(c('10.88.0.0/16'))).toBe('10.88.0.1/16');
  });
  it('range problems: CGNAT (Tailscale), public, too wide/narrow', () => {
    expect(vpnRangeProblem(c('10.88.0.0/16'))).toBeNull();
    expect(vpnRangeProblem(c('100.96.0.0/16'))).toBe('cgnat');
    expect(vpnRangeProblem(c('8.8.0.0/16'))).toBe('notPrivate');
    expect(vpnRangeProblem(c('10.0.0.0/7'))).toBe('prefix');
    expect(vpnRangeProblem(c('10.88.0.0/28'))).toBe('prefix');
  });
});

describe('host route table (/proc/net/route, little-endian hex)', () => {
  const table = [
    'Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT',
    'ens19\t00000000\t012A000A\t0003\t0\t0\t0\t00000000\t0\t0\t0',
    'ens19\t002A000A\t00000000\t0001\t0\t0\t0\t00FFFFFF\t0\t0\t0',
    'docker0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0',
    'br-37fb\t0000A8C0\t00000000\t0001\t0\t0\t0\t00F0FFFF\t0\t0\t0',
  ].join('\n');
  it('decodes LAN and bridges, skips the default route', () => {
    expect(parseRouteTable(table).map((r) => `${r.iface} ${formatCidr(r.cidr)}`)).toEqual([
      'ens19 10.0.42.0/24', 'docker0 172.17.0.0/16', 'br-37fb 192.168.0.0/20',
    ]);
  });
});

describe('CD node config', () => {
  const cfg = yaml.load(buildCdNodeConfig()) as Record<string, any>;
  it('is lighthouse AND relay, listens on 4242, re-announce interval 10', () => {
    expect(cfg.lighthouse).toEqual({ am_lighthouse: true, interval: 10 });
    expect(cfg.relay.am_relay).toBe(true);
    expect(cfg.listen).toEqual({ host: '0.0.0.0', port: 4242 });
    expect(cfg.tun.dev).toBe('nebula1');
  });
  it('firewall: inbound only the phase-2 port (pending group) and the cert broker port (enrolled machines, lot 4), outbound open for returns', () => {
    expect(cfg.firewall.inbound).toEqual([{ port: 4243, proto: 'tcp', group: 'enroll-pending' }, { port: 4244, proto: 'tcp', group: 'offlan' }]);
    expect(cfg.firewall.outbound).toEqual([{ port: 'any', proto: 'any', host: 'any' }]);
  });
  it('reads its PKI from the shared volume and carries the blocklist', () => {
    expect(cfg.pki).toEqual({ ca: '/config/ca.crt', cert: '/config/node.crt', key: '/config/node.key', blocklist: [] });
    expect((yaml.load(buildCdNodeConfig({ blocklist: ['abc'] })) as any).pki.blocklist).toEqual(['abc']);
  });
});

describe('nebula-cert print -json', () => {
  // Real 1.11.2 output shape (array), trimmed.
  const real = '[{"curve":"CURVE25519","details":{"groups":["cd-core"],"name":"cd-core","networks":["10.88.0.1/16"],"notAfter":"2031-10-05T10:57:00Z"},"fingerprint":"92d3381eb38cf878","version":2}]';
  it('reads the 1.11 array layout and the older single-object layout', () => {
    expect(parsePrinted(real)).toEqual({ fingerprint: '92d3381eb38cf878', notAfter: new Date('2031-10-05T10:57:00Z') });
    expect(parsePrinted(JSON.stringify(JSON.parse(real)[0])).fingerprint).toBe('92d3381eb38cf878');
  });
  it('refuses an unexpected shape instead of storing garbage', () => {
    expect(() => parsePrinted('[]')).toThrow('Unexpected nebula-cert print output');
  });
});

describe('range preflight', () => {
  const routes = async () => [
    { iface: 'ens19', cidr: c('10.0.42.0/24') }, { iface: 'br-37fb', cidr: c('192.168.0.0/20') }, { iface: 'nebula1', cidr: c('10.88.0.0/16') },
  ];
  const client = { listNetworks: async () => [{ Name: 'proj_default', IPAM: { Config: [{ Subnet: '192.168.0.0/20' }] } }] } as never;
  it('free range: valid (our own nebula1 route is not a conflict)', async () => {
    expect(await runPreflight('10.88.0.0/16', { routes, client })).toEqual({ valid: true, problem: null, conflicts: [], hostRoutesChecked: true });
  });
  it('LAN overlap from the host table; a Docker pool is named after its network, not br-xxxx', async () => {
    expect((await runPreflight('10.0.0.0/16', { routes, client })).conflicts).toEqual([{ source: 'host', name: 'ens19', cidr: '10.0.42.0/24' }]);
    expect((await runPreflight('192.168.0.0/16', { routes, client })).conflicts).toEqual([{ source: 'docker', name: 'proj_default', cidr: '192.168.0.0/20' }]);
  });
  it('host table not mounted: Docker networks still checked, flagged as partial', async () => {
    const r = await runPreflight('192.168.0.0/16', { routes: async () => null, client });
    expect(r).toMatchObject({ valid: false, hostRoutesChecked: false, conflicts: [{ source: 'docker', name: 'proj_default' }] });
  });
});
