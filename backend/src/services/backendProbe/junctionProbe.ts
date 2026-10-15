// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 2 — probe the junctions of a service (host:port as Traefik dials them) and persist the facts
 * on the junction. Bounded and cached: at most MAX_PER_RUN junctions, CONCURRENCY at a time, and a junction
 * attempted less than DEBOUNCE_MS ago is skipped unless forced (never probed on a page load — only on a save
 * or an explicit re-probe). Point-in-time: a probe that reaches nothing records the attempt and its error,
 * and leaves the last measured facts untouched (an outage is the operational side, not a posture).
 * The probe verifies what Traefik verifies: the junction's strict server name and trust anchor when set (brique 3),
 * else the backend host against the public roots.
 */
import prisma from '../../config/database.js';
import { probeBackendTls, type BackendProbeResult, type BackendProbeTarget } from './backendTlsProbe.js';

export const DEBOUNCE_MS = 60_000;
export const MAX_PER_RUN = 10;
const CONCURRENCY = 3;

export interface JunctionProbeDeps {
  probe: (t: BackendProbeTarget) => Promise<BackendProbeResult>;
  now: () => Date;
}
const defaultDeps: JunctionProbeDeps = { probe: probeBackendTls, now: () => new Date() };

/** What a probe writes on the junction: the facts when something answered, only the attempt otherwise. */
export function probeUpdate(r: BackendProbeResult, now: Date): Record<string, unknown> {
  if (!r.reachable) return { tlsProbeAttemptAt: now, tlsProbeError: r.error ?? 'unreachable' };
  return {
    tlsProbedAt: now, tlsProbeAttemptAt: now, tlsSpeaks: r.speaksTls, tlsChainValid: r.chainValid, tlsAnswersClear: r.answersClear,
    tlsProbeName: r.expectedName, tlsIssuer: r.issuer, tlsNotAfter: r.notAfter ? new Date(r.notAfter) : null,
    tlsVerifyError: r.verifyError, tlsProbeError: r.speaksTls ? null : r.error, tlsSans: r.sans,
  };
}

export async function probeServiceJunctions(serviceId: string, { force = false }: { force?: boolean } = {}, deps: JunctionProbeDeps = defaultDeps): Promise<number> {
  const now = deps.now();
  const junctions = await prisma.serviceBackend.findMany({
    where: { serviceId },
    select: { id: true, port: true, tlsProbeAttemptAt: true, verifyServerName: true, verifyAnchor: { select: { pem: true } }, backend: { select: { host: true } } },
  });
  const due = junctions
    .filter((j) => force || !j.tlsProbeAttemptAt || now.getTime() - j.tlsProbeAttemptAt.getTime() >= DEBOUNCE_MS)
    .slice(0, MAX_PER_RUN);
  await probeJunctions(due, now, deps);
  return due.length;
}

/** Probe and persist a set of junctions, CONCURRENCY at a time (shared by the save trigger and the sweep). */
type ProbeJunction = { id: string; port: number; backend: { host: string }; verifyServerName?: string | null; verifyAnchor?: { pem: string } | null };
export async function probeJunctions(junctions: ProbeJunction[], now: Date, deps: JunctionProbeDeps = defaultDeps): Promise<void> {
  for (let i = 0; i < junctions.length; i += CONCURRENCY) {
    await Promise.all(junctions.slice(i, i + CONCURRENCY).map(async (j) => {
      const r = await deps.probe({ host: j.backend.host, port: j.port, expectedName: j.verifyServerName ?? undefined, ca: j.verifyAnchor?.pem });
      await prisma.serviceBackend.update({ where: { id: j.id }, data: probeUpdate(r, now) });
    }));
  }
}

/** After a save: fire and forget — the save never waits on (nor fails because of) a backend probe. */
export function probeServiceInBackground(serviceId: string): void {
  probeServiceJunctions(serviceId).catch((err: Error) => console.error(`[BackendTlsProbe] service ${serviceId}:`, err.message));
}
