// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Track 2 brique 3 Part B — the cert agent drives the transport. When an agent has INSTALLED a certificate on a
 * backend and the deployment is linked to a service, CD knows that certificate's name: the service's https
 * junctions are set to strict bridging against it — `serverName` = the certificate's name, verified against the
 * PUBLIC roots (the agent's certificate is a public ACME one, CENTRAL or ISOLATED): robust to every renewal, no pin.
 * Idempotent reconciliation (after an install report, a deployment change, a revocation, and every 5 minutes):
 *  - never over a manual setting (verifyByAgent=false with a value): a person's choice wins;
 *  - only when ALL https junctions of the service are on the agent's backend (Traefik's transport is per service);
 *  - only after the probe checks that exact verification (reachable + chain valid) — never a broken route;
 *  - what the agent set is removed once no installed deployment covers it any more.
 */
import prisma from '../../config/database.js';
import { probeBackendTls, type BackendProbeResult, type BackendProbeTarget } from '../../services/backendProbe/backendTlsProbe.js';
import { autoApplyForService } from '../../routes/services/crud.js';

type Probe = (t: BackendProbeTarget) => Promise<BackendProbeResult>;
export interface AgentTransportDeps { probe: Probe; apply: (serviceId: string) => Promise<unknown> }
const defaultDeps: AgentTransportDeps = { probe: probeBackendTls, apply: autoApplyForService };

export interface AgentTransportRun { applied: string[]; removed: string[]; skipped: Array<{ serviceId: string; reason: string }> }

/** The certificate name to verify against: the first concrete (non-wildcard) name of the deployment. */
export const agentServerName = (names: string[]): string | null => names.find((n) => n && !n.startsWith('*')) ?? null;

export async function syncAgentTransport(deps: AgentTransportDeps = defaultDeps): Promise<AgentTransportRun> {
  const run: AgentTransportRun = { applied: [], removed: [], skipped: [] };
  const deployments = await prisma.agentDeployment.findMany({
    where: { serviceId: { not: null }, lastInstalledAt: { not: null }, consumer: { revokedAt: null, backendId: { not: null } } },
    select: { names: true, serviceId: true, consumer: { select: { backendId: true } } },
  });
  const wanted = new Map<string, string>(); // junction id → server name
  const touched = new Set<string>();
  for (const d of deployments) {
    const serviceId = d.serviceId as string;
    const name = agentServerName(d.names);
    if (!name) { run.skipped.push({ serviceId, reason: 'only wildcard names: no concrete server name to verify' }); continue; }
    const https = await prisma.serviceBackend.findMany({
      where: { serviceId, protocol: 'https' },
      select: { id: true, port: true, backendId: true, verifyServerName: true, verifyAnchorId: true, verifyByAgent: true, backend: { select: { host: true } } },
    });
    if (https.length === 0) continue; // still http: a recommendation, never an automatic protocol flip
    if (https.some((j) => j.backendId !== d.consumer.backendId)) { run.skipped.push({ serviceId, reason: 'https backends other than the agent\'s: one transport per service' }); continue; }
    if (https.some((j) => !j.verifyByAgent && (j.verifyServerName || j.verifyAnchorId))) { run.skipped.push({ serviceId, reason: 'a manual verification is set: left as is' }); continue; }
    if (https.every((j) => j.verifyByAgent && j.verifyServerName === name && !j.verifyAnchorId)) { https.forEach((j) => wanted.set(j.id, name)); continue; }
    const results = await Promise.all(https.map((j) => deps.probe({ host: j.backend.host, port: j.port, expectedName: name })));
    if (!results.every((r) => r.reachable && r.speaksTls && r.chainValid)) { https.forEach((j) => j.verifyByAgent && wanted.set(j.id, j.verifyServerName ?? name)); run.skipped.push({ serviceId, reason: `the backend does not pass verification against ${name} (or is unreachable): not applied` }); continue; }
    await prisma.serviceBackend.updateMany({ where: { id: { in: https.map((j) => j.id) } }, data: { verifyServerName: name, verifyAnchorId: null, verifyByAgent: true } });
    https.forEach((j) => wanted.set(j.id, name));
    touched.add(serviceId);
    run.applied.push(serviceId);
  }
  // What the agent set and no installed deployment wants any more → back to the state without the automation.
  const stale = await prisma.serviceBackend.findMany({ where: { verifyByAgent: true }, select: { id: true, serviceId: true } });
  const gone = stale.filter((j) => !wanted.has(j.id));
  if (gone.length) {
    await prisma.serviceBackend.updateMany({ where: { id: { in: gone.map((j) => j.id) } }, data: { verifyServerName: null, verifyAnchorId: null, verifyByAgent: false } });
    for (const j of gone) { touched.add(j.serviceId); if (!run.removed.includes(j.serviceId)) run.removed.push(j.serviceId); }
  }
  for (const serviceId of touched) await deps.apply(serviceId).catch((e: Error) => console.error(`[AgentTransport] apply ${serviceId}:`, e.message));
  if (run.applied.length || run.removed.length) console.log(`[AgentTransport] strict verification by agent — applied: ${run.applied.length}, removed: ${run.removed.length}`);
  return run;
}

/** Fire and forget after an agent event (install report, deployment change, revocation). */
export function syncAgentTransportSoon(): void {
  syncAgentTransport().catch((e: Error) => console.error('[AgentTransport] sync failed:', e.message));
}
