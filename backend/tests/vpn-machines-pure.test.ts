/**
 * VPN L2 — pure pieces: VPN address allocation, machine config (interval 10, inbound only
 * from cd-core), and the one-command installer (pinned Nebula + checksum, files 0600,
 * systemd, never calls CD back).
 */
import { describe, it, expect } from '@jest/globals';
import { execFileSync } from 'child_process';
import yaml from 'js-yaml';

const { parseCidr, allocateHostIp } = await import('../src/modules/vpn/cidr.js');
const { buildMachineConfig } = await import('../src/modules/vpn/machineConfig.js');
const { buildInstallScript, buildEnrollCommand } = await import('../src/modules/vpn/enrollCommand.js');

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

describe('one-command installer', () => {
  const bundle = { name: 'srv-b', caCert: 'CA PEM\n', cert: 'HOST PEM\n', key: '-----BEGIN NEBULA X25519 PRIVATE KEY-----\nabc\n', config: 'pki: {}\n' };
  const script = buildInstallScript(bundle);
  it('pins Nebula 1.11.2 with the official checksums of both architectures and verifies them', () => {
    expect(script).toContain('releases/download/v1.11.2/nebula-linux-$ARCH.tar.gz');
    expect(script).toContain('6140d33f2ec21ce7f6b655b5bc820e93a684d97e51d0ddcf907324b5b28aac1e');
    expect(script).toContain('85d10e7bc2d121193c1392a1a919172ded7c413f46e602138281cfa9fa1b0231');
    expect(script).toContain('sha256sum -c -');
  });
  it('writes the four files 0600 under a 0700 /etc/nebula and installs a systemd unit', () => {
    expect(script).toMatch(/chmod 0700 \/etc\/nebula/);
    expect(script).toMatch(/chmod 0600 \/etc\/nebula\/\*/);
    expect(script).toContain('systemctl enable --now nebula');
    for (const [file, content] of [['ca.crt', bundle.caCert], ['host.crt', bundle.cert], ['host.key', bundle.key], ['config.yml', bundle.config]]) {
      const m = script.match(new RegExp(`echo '([A-Za-z0-9+/=]+)' \\| base64 -d > /etc/nebula/${file.replace('.', '\\.')}`));
      expect(Buffer.from(m![1], 'base64').toString()).toBe(content);
    }
  });
  it('never calls CentralDispatch back (only GitHub), and is valid sh', () => {
    expect(script.match(/https?:\/\/[^\s"']+/g)).toEqual(['https://github.com/slackhq/nebula/releases/download/v1.11.2/nebula-linux-$ARCH.tar.gz']);
    expect(() => execFileSync('sh', ['-n'], { input: script })).not.toThrow();
  });
  it('the command is ONE line that decodes to the script (root or sudo)', () => {
    const cmd = buildEnrollCommand(bundle);
    expect(cmd).not.toContain('\n');
    expect(Buffer.from(cmd.match(/^echo '([A-Za-z0-9+/=]+)'/)![1], 'base64').toString()).toBe(script);
    expect(cmd).toMatch(/\| base64 -d \| \{ \[ "\$\(id -u\)" = 0 \] && sh \|\| sudo sh; \}$/);
  });
});
