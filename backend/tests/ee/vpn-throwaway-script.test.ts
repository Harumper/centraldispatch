// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Throwaway enrollment (J2) — the pasted script. POSIX, self-contained (no call to CD's HTTP
 * address: only the VPN), checks BEFORE anything is used, keygen on the machine, phase 2 over
 * CD's VPN address, restart (not SIGHUP) onto the real cert; clear errors; nothing injectable.
 */
import { describe, it, expect } from '@jest/globals';
import { execFileSync } from 'child_process';
import { writeFileSync, mkdtempSync } from 'fs';
import os from 'os';
import path from 'path';
import { buildThrowawayScript, buildThrowawayCommand } from '../../src/ee/vpn/enrollScript.js';

const m = {
  sessionId: 's1', nodeName: 'nas-1', pendingIp: '10.88.255.254', expiresAt: new Date('2026-10-13T10:10:00Z'),
  caCert: 'CA-PEM', cert: 'THROWAWAY-CERT', key: 'THROWAWAY-KEY', nonce: 'A'.repeat(43),
  lighthouseIp: '10.88.0.1', endpoint: 'vpn.example.test:4242', enrollPort: 4243,
};
const script = buildThrowawayScript(m);
const lines = script.split('\n');
const at = (re: RegExp) => lines.findIndex((l) => re.test(l));

describe('throwaway enrollment script', () => {
  it('is valid POSIX sh', () => {
    const f = path.join(mkdtempSync(path.join(os.tmpdir(), 'ts-')), 's.sh');
    writeFileSync(f, script);
    expect(() => execFileSync('sh', ['-n', f])).not.toThrow();
  });

  it('robust: set -eu, umask 077, cleanup trap (throwaway files and pending Nebula removed)', () => {
    expect(script).toMatch(/^set -eu$/m); expect(script).toMatch(/^umask 077$/m);
    expect(script).toMatch(/^trap cleanup EXIT$/m);
    expect(script).toContain('rm -f /etc/nebula/enroll.crt /etc/nebula/enroll.key /etc/nebula/enroll.yml');
  });

  it('a running Nebula is never left stopped: same machine already enrolled → untouched; an older enrollment is restored on failure', () => {
    expect(at(/already enrolled as/)).toBeLessThan(at(/^  systemctl stop nebula; STOPPED=1/));
    expect(script).toContain('[ -z "$STOPPED" ] || [ -n "$DONE" ] || systemctl start nebula');
    expect(at(/^DONE=1$/)).toBe(at(/^systemctl restart nebula$/) + 1);
  });

  it('checks root, tools and expiry before downloading or joining (a failed check uses nothing)', () => {
    const firstAction = at(/curl -fsSL -o/);
    for (const re of [/id -u/, /command -v systemctl/, /date \+%s/]) expect(at(re)).toBeLessThan(firstAction);
    expect(script).toMatch(/Run this script as root .*Nothing was used/);
  });

  it('never calls CD over HTTP(S) outside the VPN: only the internal address and github.com', () => {
    const hosts = new Set([...script.matchAll(/(https?):\/\/([^\s"'/:]+)/g)].map((u) => `${u[1]}://${u[2]}`));
    expect([...hosts].sort()).toEqual(['http://10.88.0.1', 'https://github.com']);
  });

  it('order: pending join → LOCAL keygen → phase 2 (public key + nonce) → verify → restart', () => {
    const order = [/nebula -config \/etc\/nebula\/enroll\.yml/, /nebula-cert" keygen/, /\/phase2 /, /nebula-cert" verify/, /^systemctl restart nebula$/].map(at);
    expect(order.every((x) => x >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(script).not.toMatch(/^(kill -HUP|systemctl reload)/m); // ExecReload in the unit is fine
    expect(script).toContain(`printf '%s\\n' '${m.nonce}'; cat "$TMP/host.pub"`);
    expect(script).not.toMatch(/host\.key[^\n]*curl|curl[^\n]*host\.key/);
  });

  it('clear errors: used/expired (403) → relaunch, unreachable → UDP/NAT, checksum', () => {
    expect(script).toMatch(/403\) fail "This enrollment script was already used, has expired, or was replaced by a relaunch\. In CentralDispatch, click/);
    expect(script).toMatch(/Either this script was already used or replaced by a relaunch .* Or UDP vpn\.example\.test:4242 is not reachable from this machine: check the router port forward, firewall and NAT/);
    expect(script).toMatch(/already enrolled as \\"nas-1\\" and its VPN service is running: nothing to do/);
    expect(script).toMatch(/Checksum mismatch/);
  });

  it('the pending config accepts no inbound connection; the real one only cd-core', () => {
    const decoded = [...script.matchAll(/printf '%s' '([A-Za-z0-9+/=]+)' \| base64 -d > \/etc\/nebula\/(\S+)/g)].map(([, b, f]) => [f, Buffer.from(b, 'base64').toString()]);
    const files = Object.fromEntries(decoded);
    expect(Object.keys(files).sort()).toEqual(['ca.crt', 'config.yml', 'enroll.crt', 'enroll.key', 'enroll.yml']);
    expect(files['enroll.yml']).toMatch(/inbound: \[\]/);
    expect(files['enroll.yml']).toContain('/etc/nebula/enroll.key');
    expect(files['config.yml']).toMatch(/group: cd-core/);
  });

  it('nothing from the materials can inject shell', () => {
    const evil = buildThrowawayScript({ ...m, nodeName: 'x"; reboot; "', lighthouseIp: '10.88.0.1;id', endpoint: 'h$(id):1', nonce: "a';id;'" });
    expect(evil).toContain('enrollment of "xreboot"');
    expect(evil).not.toMatch(/; reboot|;id|\$\(id\)|a';/);
  });

  it('the paste line is the same script, base64, through sudo', () => {
    const cmd = buildThrowawayCommand(script);
    expect(cmd).toMatch(/^printf '%s' '[A-Za-z0-9+/=]+' \| base64 -d \| sudo sh$/);
    expect(Buffer.from(cmd.split("'")[3], 'base64').toString()).toBe(script);
  });
});
