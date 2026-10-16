// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 3 — set (or clear) the strict verification of a service: one server name and/or one trust
 * anchor for ALL its https junctions (Traefik's serversTransport is per service). Before anything is written,
 * the backend probe checks the EXACT verification Traefik would do (that name, that anchor): a backend that
 * answers but fails it is refused unless explicitly confirmed — a wrong strict transport is a broken route.
 * A backend CD cannot reach cannot be checked: applied, with a warning. Skip-verify on → refused (it would win).
 * Brique 5-bis — `skipVerifyOff`: from a service whose verification is SKIPPED (a working backend), turn skip-verify
 * off AND set the name / anchor in ONE write (one reconciliation, one transport), STRICTER than the default: the
 * probe must CONFIRM the target verification on every https junction. A failure is refused with no override
 * (confirming would knowingly break the route); an unreachable backend is refused too (never flip on an unknown).
 * Refused → nothing written, skip-verify stays on. Without skip-verify on, the flag changes nothing.
 */
import prisma from '../../config/database.js';
import { probeBackendTls, type BackendProbeResult, type BackendProbeTarget } from './backendTlsProbe.js';

export interface StrictInput { serverName: string | null; anchorId: string | null; confirm?: boolean; skipVerifyOff?: boolean }
export interface StrictFailure { target: string; reason: string }
export type StrictOutcome =
  | { ok: true; applied: number; unchecked: string[]; skipVerifyTurnedOff?: true }
  | { ok: false; status: number; body: { error: string; code: string; failures?: StrictFailure[]; unreachable?: string[]; noOverride?: true } };

type Probe = (t: BackendProbeTarget) => Promise<BackendProbeResult>;

const NAME_RE = /^(?=.{1,253}$)[a-zA-Z0-9*]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)*$|^\d{1,3}(\.\d{1,3}){3}$/;

export async function applyStrictVerification(serviceId: string, input: StrictInput, probe: Probe = probeBackendTls): Promise<StrictOutcome> {
  const serverName = input.serverName?.trim() || null;
  const anchorId = input.anchorId || null;
  if (serverName && !NAME_RE.test(serverName)) return { ok: false, status: 400, body: { error: 'Invalid server name', code: 'INVALID_SERVER_NAME' } };
  const service = await prisma.service.findUnique({
    where: { id: serviceId },
    select: { insecureSkipVerify: true, backends: { select: { id: true, port: true, protocol: true, backend: { select: { host: true } } } } },
  });
  if (!service) return { ok: false, status: 404, body: { error: 'Service not found', code: 'NOT_FOUND' } };
  const https = service.backends.filter((j) => j.protocol.toLowerCase() === 'https');
  const atomic = !!input.skipVerifyOff && service.insecureSkipVerify; // brique 5-bis: the strict branch
  const clearing = !serverName && !anchorId && !atomic; // atomic with no name / anchor = the host on the public roots, probed too
  if (!clearing && https.length === 0) return { ok: false, status: 400, body: { error: 'A strict verification applies to https backends — this service has none', code: 'NO_HTTPS_BACKEND' } };
  if (!clearing && !atomic && service.insecureSkipVerify) return { ok: false, status: 409, body: { error: 'Certificate verification is skipped on this service — turn « skip verification » off first', code: 'SKIP_VERIFY_ON' } };
  const anchor = anchorId ? await prisma.trustAnchor.findUnique({ where: { id: anchorId }, select: { pem: true } }) : null;
  if (anchorId && !anchor) return { ok: false, status: 400, body: { error: 'Unknown trust anchor', code: 'UNKNOWN_ANCHOR' } };

  const unchecked: string[] = [];
  if (!clearing) {
    const failures: StrictFailure[] = [];
    for (const j of https) {
      const target = `${j.backend.host}:${j.port}`;
      const r = await probe({ host: j.backend.host, port: j.port, expectedName: serverName ?? j.backend.host, ca: anchor?.pem });
      if (!r.reachable) unchecked.push(target);
      else if (!r.speaksTls || !r.chainValid) failures.push({ target, reason: r.speaksTls ? (r.verifyError ?? 'chain not valid') : (r.error ?? 'no TLS') });
    }
    if (atomic && failures.length) { // no override: confirming would knowingly turn a working backend into a broken route
      return { ok: false, status: 409, body: { error: 'The backend does not pass this verification — skip-verify stays on (turning it off would break the route)', code: 'STRICT_VERIFY_FAILS', failures, noOverride: true } };
    }
    if (atomic && unchecked.length) { // never flip skip-verify on an unknown
      return { ok: false, status: 409, body: { error: 'CD cannot reach the backend to confirm this verification — skip-verify stays on; retry when it is reachable', code: 'SKIP_VERIFY_OFF_UNREACHABLE', unreachable: unchecked } };
    }
    if (failures.length && !input.confirm) {
      return { ok: false, status: 409, body: { error: 'The backend does not pass this verification — Traefik would refuse it (broken route)', code: 'STRICT_VERIFY_FAILS', failures } };
    }
  }
  const junctions = prisma.serviceBackend.updateMany({ where: { id: { in: https.map((j) => j.id) } }, data: { verifyServerName: serverName, verifyAnchorId: anchorId, verifyByAgent: false } }); // a person takes over: the agent automation leaves it alone
  if (!atomic) { await junctions; return { ok: true, applied: https.length, unchecked }; }
  await prisma.$transaction([prisma.service.update({ where: { id: serviceId }, data: { insecureSkipVerify: false } }), junctions]); // ONE write: never verified-off-but-unnamed
  return { ok: true, applied: https.length, unchecked, skipVerifyTurnedOff: true };
}

/** The strict verification of a service as stored (its first https junction carrying one) — to copy onto a new junction. */
export async function serviceStrictVerification(serviceId: string): Promise<{ verifyServerName: string | null; verifyAnchorId: string | null; verifyByAgent: boolean } | null> {
  const j = await prisma.serviceBackend.findFirst({
    where: { serviceId, protocol: 'https', OR: [{ verifyServerName: { not: null } }, { verifyAnchorId: { not: null } }] },
    select: { verifyServerName: true, verifyAnchorId: true, verifyByAgent: true },
  });
  return j ?? null;
}
