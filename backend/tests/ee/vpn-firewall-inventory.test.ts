// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Throwaway enrollment (J1) — firewall inventory of EVERY Nebula config CentralDispatch
 * generates. Isolation of the mesh rests on each node's INBOUND rules (spike): a throwaway
 * holder must reach nothing but the phase-2 port on CD. Fails on any inbound `host: any`, any
 * `cidr`/`ca_*` wildcard, and any rule for the pending group other than CD tcp/4243.
 */
import { describe, it, expect } from '@jest/globals';
import yaml from 'js-yaml';
import { buildCdNodeConfig } from '../../src/ee/vpn/nebulaConfig.js';
import { buildMachineConfig } from '../../src/ee/vpn/machineConfig.js';
import { PENDING_GROUP, ENROLL_PORT, CD_NODE_GROUP } from '../../src/ee/vpn/vpnConstants.js';

type Rule = Record<string, unknown>;
const fw = (text: string) => (yaml.load(text.replace(/^#.*\n/, '')) as { firewall: { inbound: Rule[]; outbound: Rule[] } }).firewall;

const CONFIGS: Record<string, string> = {
  cd: buildCdNodeConfig({ blocklist: ['x'] }),
  machine: buildMachineConfig({ lighthouseIp: '10.88.0.1', endpoint: 'vpn.example.test:4242' }),
  pending: buildMachineConfig({ lighthouseIp: '10.88.0.1', endpoint: 'vpn.example.test:4242', pending: true }),
};

/** Why an inbound rule opens too much, or null. Only a group (or groups) scope is allowed. */
function tooWide(r: Rule): string | null {
  if (r.host !== undefined) return `host: ${String(r.host)}`;
  for (const k of ['cidr', 'local_cidr', 'ca_name', 'ca_sha']) if (r[k] !== undefined) return `${k} scope`;
  if (r.group === undefined && r.groups === undefined) return 'no group scope';
  if (r.group === 'any') return 'group: any';
  return null;
}
const groupsOf = (r: Rule) => [r.group, ...((r.groups as string[] | undefined) ?? [])].filter(Boolean);

describe('Nebula firewall inventory (every generated config)', () => {
  for (const [name, text] of Object.entries(CONFIGS)) {
    it(`${name}: no inbound rule wider than a group`, () => {
      expect(fw(text).inbound.map(tooWide).filter(Boolean)).toEqual([]);
    });
  }

  it('the pending group reaches ONLY CD tcp/4243 (phase 2) — nothing on machines', () => {
    const pendingRules = Object.entries(CONFIGS).flatMap(([name, t]) => fw(t).inbound.filter((r) => groupsOf(r).includes(PENDING_GROUP)).map((r) => ({ name, ...r })));
    expect(pendingRules).toEqual([{ name: 'cd', port: ENROLL_PORT, proto: 'tcp', group: PENDING_GROUP }]);
  });

  it('CD accepts no inbound connection except phase 2 (pending) and the cert broker (enrolled machines, lot 4); machines only from cd-core; a pending machine nothing', () => {
    expect(fw(CONFIGS.cd).inbound).toEqual([{ port: ENROLL_PORT, proto: 'tcp', group: PENDING_GROUP }, { port: 4244, proto: 'tcp', group: 'offlan' }]);
    expect(fw(CONFIGS.machine).inbound).toEqual([{ port: 'any', proto: 'any', group: CD_NODE_GROUP }]);
    expect(fw(CONFIGS.pending).inbound).toEqual([]);
  });

  it('the checker catches a wide rule (self-test)', () => {
    expect(tooWide({ port: 'any', proto: 'any', host: 'any' })).toMatch(/host/);
    expect(tooWide({ port: 22, proto: 'tcp', cidr: '0.0.0.0/0' })).toMatch(/cidr/);
    expect(tooWide({ port: 22, proto: 'tcp', group: 'any' })).toMatch(/any/);
    expect(tooWide({ port: 4243, proto: 'tcp', group: PENDING_GROUP })).toBeNull();
  });
});
