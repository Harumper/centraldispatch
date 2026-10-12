// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — HTTP-01 on one :80: a Master that declares its own HTTP-01 resolver answers EVERY
 * challenge path first (Traefik's internal router), so a Dispatcher behind it can never pass its
 * own HTTP-01. Both directions are guarded, as a refusal (not a warning checked once):
 *  - a domain that would terminate at its Dispatcher over HTTP-01 (validateTermination);
 *  - a change on the MASTER side that would make it answer HTTP-01 while such domains exist
 *    (a per-host domain added to the Master or to a child it terminates) — `masterSideConflict`.
 * A domain wished AND active at its Dispatcher never makes the Master declare a resolver
 * (acmeModes.masterKeeps). Files mode: the Master declares no resolver at all.
 */
import prisma from '../../../config/database.js';
import { brokerAvailable } from './termination.js';

const masterOf = async (traefikId: string | null) => {
  if (!traefikId) return null;
  const t = await prisma.traefikInstance.findUnique({ where: { id: traefikId }, select: { id: true, role: true, parentId: true } });
  return t?.role === 'MASTER' ? t.id : t?.parentId ?? null;
};

/** Does the Master (or one of its children it terminates) answer HTTP-01 itself? `exceptDomainId`: the domain being changed. */
export async function masterAnswersHttp01(masterId: string, exceptDomainId?: string): Promise<boolean> {
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true, acmeChallengeType: true } });
  if (s?.masterTlsSource === 'CD_FILES') return false; // files mode: the Master declares no resolver
  if (s?.acmeChallengeType !== 'DNS') return true;
  return (await prisma.domain.count({ where: {
    certMode: 'HTTP_PER_HOST', ...(exceptDomainId ? { id: { not: exceptDomainId } } : {}),
    traefik: { OR: [{ id: masterId }, { parentId: masterId }] },
    NOT: { tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER' }, // wished AND active at the Dispatcher: no Master resolver
  } })) > 0;
}

/** The domains of this Master's tree a Dispatcher terminates over HTTP-01 (ISOLATED, without the broker or per-host). */
export async function dispatcherHttp01Domains(masterId: string, exceptDomainId?: string): Promise<string[]> {
  const rows = await prisma.domain.findMany({ where: {
    traefik: { role: 'DISPATCHER', parentId: masterId, wafEnabled: false }, tlsTermination: 'DISPATCHER', dispatcherCustody: 'ISOLATED',
    certificateType: { not: 'NONE' }, ...(exceptDomainId ? { id: { not: exceptDomainId } } : {}),
  }, select: { name: true, certMode: true } });
  return rows.filter((d) => d.certMode === 'HTTP_PER_HOST' || !brokerAvailable()).map((d) => d.name);
}

/**
 * The Master-side refusal: the domain `d` (after the change) would make its Master answer HTTP-01
 * — per-host, on the Master or on a child where the Master still terminates — while Dispatchers
 * of that Master pass their own HTTP-01. Null when fine.
 */
export async function masterSideConflict(d: { id?: string; traefikId: string | null; certMode: string; tlsTermination: string }): Promise<string | null> {
  if (d.certMode !== 'HTTP_PER_HOST' || d.tlsTermination === 'DISPATCHER') return null; // a domain terminating at its Dispatcher is validateTermination's
  const masterId = await masterOf(d.traefikId);
  if (!masterId) return null;
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } });
  if (s?.masterTlsSource === 'CD_FILES') return null;
  const blocked = await dispatcherHttp01Domains(masterId, d.id);
  return blocked.length ? `A per-host (HTTP-01) domain here would give the Master an HTTP-01 resolver, which would swallow the HTTP-01 challenges of ${blocked.join(', ')} (terminated by their Dispatcher) — use DNS_WILDCARD, the broker for those, or a Master in files mode` : null;
}
