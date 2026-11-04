// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — what `certsMaster status` shows of the Dispatcher cran: per Dispatcher terminating (or about
 * to), its domains (wish / where TLS ends now / custody / mode). Nothing here acts. Lot D2: no broker identity
 * any more (the broker is gone).
 */
import prisma from '../../../config/database.js';
import { TERMINATED_BY_DISPATCHER_WHERE } from './termination.js';

export async function dispatcherTlsStatus() {
  const rows = await prisma.domain.findMany({
    where: TERMINATED_BY_DISPATCHER_WHERE,
    select: { name: true, tlsTermination: true, tlsTerminationActive: true, dispatcherCustody: true, certMode: true, traefik: { select: { id: true, containerName: true } } },
    orderBy: { name: 'asc' },
  });
  const byDispatcher = new Map<string, { dispatcher: string; id: string; domains: Array<Record<string, unknown>> }>();
  for (const r of rows) {
    const key = r.traefik!.id;
    if (!byDispatcher.has(key)) byDispatcher.set(key, { dispatcher: r.traefik!.containerName, id: key, domains: [] });
    byDispatcher.get(key)!.domains.push({
      name: r.name, wish: r.tlsTermination, active: r.tlsTerminationActive, custody: r.dispatcherCustody, certMode: r.certMode,
      ...(r.tlsTermination !== r.tlsTerminationActive ? { handover: 'pending — waiting for the new terminator to hold the certificate' } : {}),
    });
  }
  return [...byDispatcher.values()].map(({ id: _id, ...d }) => d);
}
