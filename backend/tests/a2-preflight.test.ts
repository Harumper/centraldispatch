/**
 * A2-PREFLIGHT — pure decision core (evaluateTopology / evaluateFlatRemoval).
 * No Docker, no DB: feeds network states as data and asserts the verdict per
 * check family. The async wrappers only fetch these states then call this core.
 */
import { describe, it, expect } from '@jest/globals';
import { evaluateTopology, evaluateFlatRemoval, hasOtherFlatMembers, type NetState, type EvalInput } from '../src/services/traefik/networkPreflight.js';

const present = (internal = false): NetState => ({ exists: true, internal });
const absent: NetState = { exists: false, internal: false };

function netLookup(map: Record<string, NetState>) {
  return (name: string): NetState => map[name] ?? absent;
}

const baseDispatcher: EvalInput = {
  role: 'DISPATCHER', containerName: 'traefik-app-demo', externalNetworks: [],
  childContainerNames: [], parentContainerName: 'traefik-main',
  net: () => absent, masterOnSelfNetwork: false, flatHasManagedMembers: true, legacy: false,
};
const baseMaster: EvalInput = {
  role: 'MASTER', containerName: 'traefik-main', externalNetworks: [],
  childContainerNames: ['traefik-app-demo'], parentContainerName: null,
  net: () => absent, masterOnSelfNetwork: false, flatHasManagedMembers: true, legacy: false,
};

describe('evaluateTopology — DISPATCHER (cd-ctrl app-managed, A2-NETLIFE)', () => {
  it('cd-ctrl absent → NOTE (auto-created), applied=[cd-ctrl-self], NO blocker', () => {
    const p = evaluateTopology({ ...baseDispatcher, net: netLookup({}) });
    expect(p.ok).toBe(true);
    expect(p.applied).toEqual(['cd-ctrl-app-demo']);
    expect(p.blockers).toHaveLength(0);
    expect(p.notes.join(' ')).toMatch(/auto-created/);
  });

  it('EGRESS: cd-ctrl is --internal → blocker NETWORK_INTERNAL (irrecoverable)', () => {
    const p = evaluateTopology({ ...baseDispatcher, net: netLookup({ 'cd-ctrl-app-demo': present(true) }) });
    expect(p.ok).toBe(false);
    expect(p.blockers.map(b => b.code)).toContain('NETWORK_INTERNAL');
    expect(p.applied).toEqual(['cd-ctrl-app-demo']);
  });

  it('Master not attached yet → NOTE (auto-attached on deploy), NOT a blocker', () => {
    const p = evaluateTopology({ ...baseDispatcher, net: netLookup({ 'cd-ctrl-app-demo': present() }), masterOnSelfNetwork: false });
    expect(p.ok).toBe(true);
    expect(p.blockers).toHaveLength(0);
    expect(p.notes.join(' ')).toMatch(/auto-attached/);
    expect(p.applied).toEqual(['cd-ctrl-app-demo']);
  });

  it('validated: cd-ctrl exists non-internal, Master attached → applied=[cd-ctrl-self]', () => {
    const p = evaluateTopology({ ...baseDispatcher, net: netLookup({ 'cd-ctrl-app-demo': present() }), masterOnSelfNetwork: true });
    expect(p.ok).toBe(true);
    expect(p.applied).toEqual(['cd-ctrl-app-demo']);
    expect(p.blockers).toHaveLength(0);
  });
});

describe('evaluateTopology — MASTER', () => {
  it('child cd-ctrl absent → NOTE (auto-created), applied includes it (+ flat during transition), NO blocker', () => {
    const p = evaluateTopology({ ...baseMaster, net: netLookup({}) });
    expect(p.ok).toBe(true);
    expect(p.blockers).toHaveLength(0);
    expect(p.applied).toContain('cd-ctrl-app-demo');
    expect(p.applied).toContain('traefik_network'); // baseMaster.flatHasManagedMembers=true
    expect(p.notes.join(' ')).toMatch(/auto-created/);
  });

  it('external network absent → EXTERNAL_NETWORK_MISSING with "provide" fix', () => {
    const p = evaluateTopology({
      ...baseMaster, externalNetworks: ['cd-ext-netbird'],
      net: netLookup({ 'cd-ctrl-app-demo': present() }),
    });
    expect(p.blockers.map(b => b.code)).toContain('EXTERNAL_NETWORK_MISSING');
    expect(p.blockers.find(b => b.code === 'EXTERNAL_NETWORK_MISSING')?.fix).toMatch(/never creates cd-ext/);
  });

  it('validated, flat still has members → applied = [flat, cd-ctrl, ext] (transition keeps flat)', () => {
    const p = evaluateTopology({
      ...baseMaster, externalNetworks: ['cd-ext-netbird'], flatHasManagedMembers: true,
      net: netLookup({ 'cd-ctrl-app-demo': present(), 'cd-ext-netbird': present() }),
    });
    expect(p.ok).toBe(true);
    expect(p.applied[0]).toBe('traefik_network');
    expect(p.applied).toEqual(['traefik_network', 'cd-ctrl-app-demo', 'cd-ext-netbird']);
  });

  it('validated, flat empty → drops traefik_network, fully isolated', () => {
    const p = evaluateTopology({
      ...baseMaster, externalNetworks: ['cd-ext-netbird'], flatHasManagedMembers: false,
      net: netLookup({ 'cd-ctrl-app-demo': present(), 'cd-ext-netbird': present() }),
    });
    expect(p.ok).toBe(true);
    expect(p.applied).toEqual(['cd-ctrl-app-demo', 'cd-ext-netbird']);
    expect(p.applied).not.toContain('traefik_network');
  });
});

describe('evaluateTopology — kill-switch', () => {
  it('legacy MASTER → flat + external (external orthogonal to the switch)', () => {
    const p = evaluateTopology({ ...baseMaster, legacy: true, externalNetworks: ['cd-ext-netbird'] });
    expect(p.applied).toEqual(['traefik_network', 'cd-ext-netbird']);
    expect(p.notes.join(' ')).toMatch(/CD_LEGACY_TOPOLOGY/);
  });

  it('legacy DISPATCHER → flat only', () => {
    const p = evaluateTopology({ ...baseDispatcher, legacy: true });
    expect(p.applied).toEqual(['traefik_network']);
  });
});

describe('hasOtherFlatMembers — A2-FLATDROP (Master must not self-count)', () => {
  it('Master alone on flat (only itself) → false → it can drop traefik_network', () => {
    expect(hasOtherFlatMembers(['traefik-main'], 'traefik-main')).toBe(false);
  });
  it('Master + a non-migrated dispatcher still on flat → true → keep traefik_network', () => {
    expect(hasOtherFlatMembers(['traefik-main', 'traefik-app-demo'], 'traefik-main')).toBe(true);
  });
  it('flat empty → false', () => {
    expect(hasOtherFlatMembers([], 'traefik-main')).toBe(false);
  });
});

describe('end-to-end: Master alone drops flat, Master + non-migrated keeps it', () => {
  const validatedMaster = (flatHasManagedMembers: boolean): EvalInput => ({
    role: 'MASTER', containerName: 'traefik-main', externalNetworks: ['cd-ext-netbird'],
    childContainerNames: ['traefik-app-demo'], parentContainerName: null,
    net: netLookup({ 'cd-ctrl-app-demo': present(), 'cd-ext-netbird': present() }),
    masterOnSelfNetwork: false, flatHasManagedMembers, legacy: false,
  });

  it('Master is the ONLY managed container on flat → hasOtherFlatMembers=false → applied WITHOUT traefik_network', () => {
    // hasOtherFlatMembers(['traefik-main'], 'traefik-main') === false
    const p = evaluateTopology(validatedMaster(false));
    expect(p.applied).toEqual(['cd-ctrl-app-demo', 'cd-ext-netbird']);
    expect(p.applied).not.toContain('traefik_network');
  });

  it('a non-migrated dispatcher is still on flat → hasOtherFlatMembers=true → applied KEEPS traefik_network', () => {
    const p = evaluateTopology(validatedMaster(true));
    expect(p.applied[0]).toBe('traefik_network');
    expect(p.applied).toContain('cd-ctrl-app-demo');
  });

  it('kill-switch forces flat regardless of members', () => {
    const p = evaluateTopology({ ...validatedMaster(false), legacy: true });
    expect(p.applied).toEqual(['traefik_network', 'cd-ext-netbird']);
  });
});

describe('evaluateFlatRemoval — removal safety', () => {
  it('no members → ok to remove', () => {
    expect(evaluateFlatRemoval([])).toEqual({ ok: true, blockers: [] });
  });
  it('members still attached → blocked, lists who', () => {
    const r = evaluateFlatRemoval(['traefik-main', 'artifacts-a']);
    expect(r.ok).toBe(false);
    expect(r.blockers[0].code).toBe('FLAT_NETWORK_IN_USE');
    expect(r.blockers[0].message).toMatch(/traefik-main, artifacts-a/);
  });
});

// DRY-RUN nature: evaluateTopology/evaluateFlatRemoval are pure — calling them
// performs zero Docker/DB action by construction (no client is passed in).
