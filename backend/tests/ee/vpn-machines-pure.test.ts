// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN L2 — pure pieces: VPN address allocation, machine config (interval 10, inbound only
 * from cd-core), and the install pieces shared by the enrollment script (pinned Nebula +
 * checksum, systemd unit).
 */
import { describe, it, expect } from '@jest/globals';
import { execFileSync } from 'child_process';
import yaml from 'js-yaml';

const { parseCidr, allocateHostIp } = await import('../../src/ee/vpn/cidr.js');
const { buildMachineConfig } = await import('../../src/ee/vpn/machineConfig.js');
const { NEBULA_INSTALL, SYSTEMD_UNIT } = await import('../../src/ee/vpn/enrollCommand.js');

describe('allocateHostIp', () => {
  const r = parseCidr('10.88.0.0/16')!;
  it('first machine gets .2 (network .0 and CD node .1 skipped), then the lowest free', () => {
    expect(allocateHostIp(r, ['10.88.0.1'])).toBe('10.88.0.2');
    expect(allocateHostIp(r, ['10.88.0.1', '10.88.0.2', '10.88.0.4'])).toBe('10.88.0.3');
  });
  it('never hands out the broadcast address; a full range → null', () => {
    const small = parseCidr('10.88.0.0/29')!; // .0 net, .1 CD, .2-.6 machines, .7 broadcast
    const used = ['10.88.0.1', '10.88.0.2', '10.88.0.3', '10.88.0.4', '10.88.0.5'];
    expect(allocateHostIp(small, used)).toBe('10.88.0.6');
    expect(allocateHostIp(small, [...used, '10.88.0.6'])).toBeNull();
  });
});

describe('machine config', () => {
  const cfg = yaml.load(buildMachineConfig({ lighthouseIp: '10.88.0.1', endpoint: 'vpn.example.test:4242' })) as Record<string, any>;
  it('dials the CD node at the public endpoint; lighthouse + relay = CD; re-announce every 10 s', () => {
    expect(cfg.static_host_map).toEqual({ '10.88.0.1': ['vpn.example.test:4242'] });
    expect(cfg.lighthouse).toEqual({ am_lighthouse: false, interval: 10, hosts: ['10.88.0.1'] });
    expect(cfg.relay.relays).toEqual(['10.88.0.1']);
  });
  it('inbound: ONLY the cd-core group', () => {
    expect(cfg.firewall.inbound).toEqual([{ port: 'any', proto: 'any', group: 'cd-core' }]);
  });
});

describe('shared install pieces (enrollment script)', () => {
  it('pins Nebula 1.11.2 with the official checksums of both architectures and verifies them', () => {
    expect(NEBULA_INSTALL).toContain('releases/download/v1.11.2/nebula-linux-$ARCH.tar.gz');
    expect(NEBULA_INSTALL).toContain('6140d33f2ec21ce7f6b655b5bc820e93a684d97e51d0ddcf907324b5b28aac1e');
    expect(NEBULA_INSTALL).toContain('85d10e7bc2d121193c1392a1a919172ded7c413f46e602138281cfa9fa1b0231');
    expect(NEBULA_INSTALL).toContain('sha256sum -c -');
  });
  it('valid POSIX sh, no bashisms; the unit runs /etc/nebula/config.yml', () => {
    const sh = `fail() { exit 1; }\nTMP=/tmp\n${NEBULA_INSTALL}${SYSTEMD_UNIT}`;
    expect(sh).not.toMatch(/\[\[|function |<<<|pipefail/);
    expect(() => execFileSync('sh', ['-n'], { input: sh })).not.toThrow();
    expect(SYSTEMD_UNIT).toContain('ExecStart=/usr/local/bin/nebula -config /etc/nebula/config.yml');
  });
});
