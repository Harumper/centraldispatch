/**
 * A2-PREFLIGHT — network precondition controller.
 *
 * Separates VERIFY from ACT. It inspects the real Docker state + the expected DB
 * state, decides which networks an instance SHOULD be on, and reports blockers.
 * It NEVER acts: no network is created, attached, or removed here. The generator
 * (createContainer) attaches ONLY the validated `applied` subset; whatever is not
 * validated is not attached (the instance stays on traefik_network).
 *
 * Design rules (see docs/audit/a2-reseau-plan.md):
 *  - EXISTENCE: target networks must exist. Missing managed cd-ctrl-* → blocker
 *    with the exact `docker network create` to run. Missing external cd-ext-* →
 *    blocker ("provide from its stack"); never auto-created.
 *  - EGRESS: a target network must NOT be --internal (breaks egress to external
 *    IP backends → 502).
 *  - ORDER: a dispatcher only moves onto cd-ctrl-<self> once the Master is already
 *    attached to it (else the dispatcher would be cut off).
 *  - TRANSITION SAFETY: the Master keeps traefik_network while any managed
 *    container still relies on it (so migrating it never strands other dispatchers
 *    or NetBird), and drops it only once flat is empty.
 *  - REMOVAL SAFETY: traefik_network must have no attached container before removal.
 *  - Kill-switch CD_LEGACY_TOPOLOGY forces flat; external (cd-ext-*) stays attached
 *    in both modes (orthogonal) so a topology rollback never re-breaks NetBird.
 */
import prisma from '../../config/database.js';
import {
  docker, controlNetworkName, isExternal, LEGACY_FLAT_NETWORK, CD_LEGACY_TOPOLOGY,
} from './dockerClient.js';

export interface NetState { exists: boolean; internal: boolean }
export interface PreflightBlocker { code: string; message: string; fix?: string }
export interface TopologyPlan {
  ok: boolean;
  desired: string[];   // the new-model target networks (informational)
  applied: string[];   // what the generator will actually attach now (safe subset)
  blockers: PreflightBlocker[];
  notes: string[];
}

export interface EvalInput {
  role: string;
  containerName: string;
  externalNetworks: string[];
  childContainerNames: string[];
  parentContainerName?: string | null;
  net: (name: string) => NetState;
  masterOnSelfNetwork: boolean;
  flatHasManagedMembers: boolean;
  legacy: boolean;
}

const FLAT = LEGACY_FLAT_NETWORK;

/** PURE decision core — no Docker, no DB. Fully unit-testable. */
export function evaluateTopology(i: EvalInput): TopologyPlan {
  const blockers: PreflightBlocker[] = [];
  const notes: string[] = [];

  if (i.legacy) {
    const applied = i.role === 'MASTER' ? [FLAT, ...i.externalNetworks] : [FLAT];
    notes.push('CD_LEGACY_TOPOLOGY=1 → flat traefik_network forced (A2 isolation off)');
    return { ok: true, desired: applied, applied, blockers, notes };
  }

  if (i.role === 'MASTER') {
    const childCtrl = i.childContainerNames.map(controlNetworkName);
    const desired = [...childCtrl, ...i.externalNetworks];
    const applied: string[] = [];
    for (const n of childCtrl) {
      const s = i.net(n);
      if (!s.exists) blockers.push({ code: 'NETWORK_MISSING', message: `control network ${n} is absent`, fix: `docker network create --driver bridge ${n}` });
      else if (s.internal) blockers.push({ code: 'NETWORK_INTERNAL', message: `${n} is --internal (egress to external backends would 502)`, fix: `recreate ${n} without --internal` });
      else applied.push(n);
    }
    for (const n of i.externalNetworks) {
      const s = i.net(n);
      if (!s.exists) blockers.push({ code: 'EXTERNAL_NETWORK_MISSING', message: `external network ${n} is absent`, fix: `provide ${n} from its own stack (e.g. NetBird); this app never creates cd-ext-*` });
      else if (s.internal) blockers.push({ code: 'NETWORK_INTERNAL', message: `${n} is --internal`, fix: `recreate ${n} without --internal` });
      else applied.push(n);
    }
    // Transition safety: keep flat while managed containers still rely on it, or
    // while the Master has nothing isolated to land on yet.
    if (i.flatHasManagedMembers || applied.length === 0) {
      applied.unshift(FLAT);
      if (i.flatHasManagedMembers) notes.push('keeping traefik_network: managed containers still attached (transition)');
    }
    return { ok: blockers.length === 0, desired, applied, blockers, notes };
  }

  // DISPATCHER
  const self = controlNetworkName(i.containerName);
  const desired = [self];
  const s = i.net(self);
  if (!s.exists) {
    notes.push(`${self} not created yet → dispatcher stays on traefik_network (not migrated)`);
    blockers.push({ code: 'NETWORK_MISSING', message: `control network ${self} is absent`, fix: `docker network create --driver bridge ${self}` });
    return { ok: false, desired, applied: [FLAT], blockers, notes };
  }
  if (s.internal) {
    blockers.push({ code: 'NETWORK_INTERNAL', message: `${self} is --internal (egress 502 risk)`, fix: `recreate ${self} without --internal` });
    return { ok: false, desired, applied: [FLAT], blockers, notes };
  }
  if (i.parentContainerName && !i.masterOnSelfNetwork) {
    blockers.push({ code: 'MASTER_NOT_ATTACHED', message: `Master ${i.parentContainerName} is not attached to ${self} yet`, fix: `attach/recreate the Master first so it joins ${self} (order: Master before dispatcher)` });
    return { ok: false, desired, applied: [FLAT], blockers, notes };
  }
  return { ok: true, desired, applied: [self], blockers, notes };
}

/** PURE — flat-network removal safety. */
export function evaluateFlatRemoval(members: string[]): { ok: boolean; blockers: PreflightBlocker[] } {
  if (members.length === 0) return { ok: true, blockers: [] };
  return { ok: false, blockers: [{ code: 'FLAT_NETWORK_IN_USE', message: `traefik_network still has ${members.length} attached container(s): ${members.join(', ')}`, fix: 'migrate/detach them before removing traefik_network' }] };
}

/**
 * A2-FLATDROP — transition check for a Master: are there managed containers OTHER
 * THAN this instance still on traefik_network? The Master is itself attached to
 * the flat network, so it MUST be excluded from its own "can I drop flat?"
 * decision — otherwise the count never reaches zero (circular self-count) and the
 * Master never leaves traefik_network even when it is the only one left on it.
 */
export function hasOtherFlatMembers(flatMembers: string[], selfContainerName: string): boolean {
  return flatMembers.some(name => name !== selfContainerName);
}

// ─── Docker readers (read-only) ─────────────────────────────────────────────

async function inspectNetwork(name: string): Promise<NetState> {
  try {
    const info = await docker.getNetwork(name).inspect();
    return { exists: true, internal: !!(info as { Internal?: boolean }).Internal };
  } catch (e) {
    if ((e as { statusCode?: number }).statusCode === 404) return { exists: false, internal: false };
    throw e;
  }
}

function networkMemberNames(info: { Containers?: Record<string, { Name?: string }> }): string[] {
  return Object.values(info.Containers || {}).map(c => c.Name).filter((n): n is string => !!n);
}

async function isContainerOnNetwork(networkName: string, containerName: string): Promise<boolean> {
  try {
    const info = await docker.getNetwork(networkName).inspect();
    return networkMemberNames(info).includes(containerName);
  } catch { return false; }
}

async function flatManagedMembers(): Promise<string[]> {
  try {
    const info = await docker.getNetwork(FLAT).inspect();
    return networkMemberNames(info);
  } catch { return []; }
}

// ─── Orchestrators (read-only) ──────────────────────────────────────────────

export interface InstancePreflight {
  instance: { id: string; name: string; role: string; containerName: string };
  plan: TopologyPlan;
  flatMembers: string[];
}

/** Dry-run: full read-only diagnostic + the `applied` set the generator would use. */
export async function preflightInstanceTopology(instanceId: string): Promise<InstancePreflight> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId },
    select: { id: true, name: true, role: true, containerName: true, parentId: true, externalNetworks: true },
  });
  if (!instance) throw new Error('Instance not found');

  const children = instance.role === 'MASTER'
    ? await prisma.traefikInstance.findMany({ where: { parentId: instance.id }, select: { containerName: true } })
    : [];

  let parentContainerName: string | null = null;
  if (instance.role !== 'MASTER' && instance.parentId) {
    const p = await prisma.traefikInstance.findUnique({ where: { id: instance.parentId }, select: { containerName: true } });
    parentContainerName = p?.containerName ?? null;
  }

  const self = controlNetworkName(instance.containerName);
  const candidates = new Set<string>([
    ...children.map(c => controlNetworkName(c.containerName)),
    ...(instance.externalNetworks || []),
    self,
  ]);
  const states = new Map<string, NetState>();
  for (const n of candidates) states.set(n, await inspectNetwork(n));

  const masterOnSelfNetwork = !!(parentContainerName && states.get(self)?.exists
    && await isContainerOnNetwork(self, parentContainerName));
  const flatMembers = await flatManagedMembers();

  const plan = evaluateTopology({
    role: instance.role,
    containerName: instance.containerName,
    externalNetworks: instance.externalNetworks || [],
    childContainerNames: children.map(c => c.containerName),
    parentContainerName,
    net: (n) => states.get(n) ?? { exists: false, internal: false },
    masterOnSelfNetwork,
    // A2-FLATDROP: exclude the Master itself — it is on the flat network too, so
    // counting it would keep traefik_network forever (circular self-count).
    flatHasManagedMembers: hasOtherFlatMembers(flatMembers, instance.containerName),
    legacy: CD_LEGACY_TOPOLOGY,
  });

  return { instance: { id: instance.id, name: instance.name, role: instance.role, containerName: instance.containerName }, plan, flatMembers };
}

/** Dry-run: is it safe to remove traefik_network? Lists who still uses it. */
export async function preflightRemoveFlatNetwork(): Promise<{ ok: boolean; members: string[]; blockers: PreflightBlocker[] }> {
  const members = await flatManagedMembers();
  return { ...evaluateFlatRemoval(members), members };
}
