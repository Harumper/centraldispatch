// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — the handover of a domain's TLS between its Master and its Dispatcher, without a gap.
 * `tlsTermination` (the wish) changes at once; `tlsTerminationActive` (what the Master follows)
 * only when the new terminator HOLDS the certificate (handoverHolds.ts):
 *  - to the Dispatcher: it is recreated if its static config needs it (its :443, resolver, mounts —
 *    automatic, no manual gesture), gets its certificate while the Master keeps terminating, then
 *    the Master switches to passthrough;
 *  - back to the Master: the Master gets its certificate while the passthrough stays, then drops it.
 * At each flip the Master is regenerated FIRST, then the Dispatcher (plainBehindMaster keeps the
 * Dispatcher's plain routers through both directions: no redirect loop, no missing TLS router).
 * Run every 30 s by the API and right after a termination change; idempotent, never throws.
 */
import prisma from '../../../config/database.js';
import { findContainerByName, docker } from '../dockerClient.js';
import { dispatcherHolds, masterHolds, type HandoverDomain } from './handoverHolds.js';

export interface HandoverDeps {
  regenerate(instanceId: string): Promise<unknown>;
  recreate(instanceId: string): Promise<unknown>;
  /** null = the container does not exist (not deployed). */
  needsRecreate(instance: { id: string; role: string; parentId: string | null; containerName: string }): Promise<boolean | null>;
  filesMode(): Promise<boolean>;
}

export type HandoverStep = { domain: string; to: 'DISPATCHER' | 'MASTER'; state: 'recreating' | 'waiting-certificate' | 'switched' | 'not-deployed' | 'ineligible' | 'error'; detail?: string };

async function defaultDeps(): Promise<HandoverDeps> {
  const { default: traefikService } = await import('../../traefikService.js');
  const { computeStaticDrift } = await import('../driftCompute.js');
  return {
    regenerate: (id) => traefikService.generateConfig(id),
    recreate: async (id) => (await import('../../containerUpdate/updateOperations.js')).recreateInstanceWithProgress(id, (step, status, message) => console.log(`[Handover] recreate ${step} ${status}: ${message}`)),
    needsRecreate: async (i) => {
      const c = await findContainerByName(i.containerName).catch(() => null);
      if (!c) return null;
      return (await computeStaticDrift(i, await docker.getContainer(c.Id).inspect())).recreateRequired === true;
    },
    filesMode: async () => (await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } }))?.masterTlsSource === 'CD_FILES',
  };
}

type Row = HandoverDomain & { id: string; tlsTermination: string; tlsTerminationActive: string; certificateType: string;
  traefik: { id: string; role: string; parentId: string | null; containerName: string; wafEnabled: boolean; parent: { id: string; containerName: string } | null } | null };

async function toDispatcher(d: Row, deps: HandoverDeps): Promise<HandoverStep> {
  const disp = d.traefik!;
  const recreate = await deps.needsRecreate(disp);
  if (recreate === null) return { domain: d.name, to: 'DISPATCHER', state: 'not-deployed' };
  if (recreate) { await deps.recreate(disp.id); return { domain: d.name, to: 'DISPATCHER', state: 'recreating', detail: `${disp.containerName} recreated for its :443` }; }
  if (!(await dispatcherHolds(d, disp))) return { domain: d.name, to: 'DISPATCHER', state: 'waiting-certificate', detail: `${disp.containerName} has no certificate for every name yet` };
  await prisma.domain.update({ where: { id: d.id }, data: { tlsTerminationActive: 'DISPATCHER' } });
  await deps.regenerate(disp.parent!.id); // the Master first: passthrough
  await deps.regenerate(disp.id);
  return { domain: d.name, to: 'DISPATCHER', state: 'switched' };
}

async function toMaster(d: Row, deps: HandoverDeps): Promise<HandoverStep> {
  const master = d.traefik?.parent ?? null;
  if (master && !(await masterHolds(d, master, await deps.filesMode()))) return { domain: d.name, to: 'MASTER', state: 'waiting-certificate', detail: `${master.containerName} has no certificate for every name yet` };
  // Track 1 lot 2: back on the Master, the custody no longer has any effect — reset it (no phantom CENTRAL).
  await prisma.domain.update({ where: { id: d.id }, data: { tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED' } });
  if (master) await deps.regenerate(master.id); // the Master first: it terminates again
  if (d.traefik) await deps.regenerate(d.traefik.id);
  return { domain: d.name, to: 'MASTER', state: 'switched' };
}

let running = false;

export async function advanceHandovers(injected?: HandoverDeps): Promise<HandoverStep[]> {
  const steps: HandoverStep[] = [];
  if (running) return steps; // a pass (a recreate) is still going: the next one picks up
  running = true;
  try {
    const rows = (await prisma.domain.findMany({
      where: { OR: [{ tlsTermination: 'DISPATCHER' }, { tlsTerminationActive: 'DISPATCHER' }] },
      select: { id: true, name: true, certMode: true, dispatcherCustody: true, certificateType: true, tlsTermination: true, tlsTerminationActive: true, routes: { select: { subdomain: true, enabled: true } },
        traefik: { select: { id: true, role: true, parentId: true, containerName: true, wafEnabled: true, parent: { select: { id: true, containerName: true } } } } },
    })).filter((d) => d.tlsTermination !== d.tlsTerminationActive) as Row[];
    if (!rows.length) return steps;
    const deps = injected ?? await defaultDeps();
    for (const d of rows) {
      try {
        const eligible = d.traefik?.role === 'DISPATCHER' && !!d.traefik.parent && !d.traefik.wafEnabled && d.certificateType !== 'NONE';
        if (d.tlsTermination === 'DISPATCHER' && !eligible) { steps.push({ domain: d.name, to: 'DISPATCHER', state: 'ineligible', detail: 'not served by a WAF-less Dispatcher behind a Master' }); continue; }
        steps.push(d.tlsTermination === 'DISPATCHER' ? await toDispatcher(d, deps) : await toMaster(d, deps));
      } catch (e) {
        steps.push({ domain: d.name, to: d.tlsTermination as 'DISPATCHER' | 'MASTER', state: 'error', detail: (e as Error).message });
      }
    }
    for (const s of steps) if (s.state !== 'waiting-certificate') console.log(`[Handover] ${s.domain} → ${s.to}: ${s.state}${s.detail ? ` (${s.detail})` : ''}`);
  } catch (e) {
    console.error('[Handover] pass failed:', (e as Error).message);
  } finally {
    running = false;
  }
  return steps;
}

let timer: ReturnType<typeof setInterval> | null = null;
export function startHandovers(): void {
  if (timer) return;
  timer = setInterval(() => {
    void advanceHandovers().then(async () => (await import('./identityRepair.js')).repairBrokerIdentities()).catch((e) => console.error('[DispatcherTls] periodic pass failed:', (e as Error).message));
  }, 30_000);
  timer.unref?.();
}
export function stopHandovers(): void { if (timer) clearInterval(timer); timer = null; }
