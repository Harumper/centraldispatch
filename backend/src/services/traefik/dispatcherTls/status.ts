// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — what `certsMaster status` shows of the Dispatcher cran: per Dispatcher terminating (or about
 * to), its domains (wish / where TLS ends now / custody / mode), its broker identity (ok, revoked,
 * unreadable — never the secret) and its last refused broker call. Nothing here acts.
 */
import prisma from '../../../config/database.js';
import { certBrokerHooks } from '../../../eeRegistry.js';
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
  const hook = certBrokerHooks()?.identityState;
  return Promise.all([...byDispatcher.values()].map(async ({ id, ...d }) => {
    const identity = hook ? await hook(id).catch(() => null) : null;
    return { ...d, brokerIdentity: identity ? { state: identity.state, lastAuthFailureAt: identity.lastAuthFailureAt, lastAuthFailure: identity.lastAuthFailure } : null };
  }));
}
