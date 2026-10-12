// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — the container env of a Dispatcher terminating TLS (empty for every other instance):
 *  - its broker identity (Pro, ee/delegation): lego httpreq variables pointing at CD's broker over
 *    the dedicated `cd-acme-<dispatcher>` network (alias cd-api), for its ISOLATED DNS-01 domains —
 *    the perimeter of that identity is exactly those domains;
 *  - LEGO_CA_CERTIFICATES when the ACME server has a private CA (CERTS_ACME_CA_FILE).
 * No DNS provider credential ever reaches a Dispatcher: CD writes the TXT records for it.
 */
import prisma from '../../../config/database.js';
import { certBrokerHooks } from '../../../eeRegistry.js';
import { API_ALIAS } from '../../certSocle/master/fileTls.js';
import { ensureApiChannel } from '../../certSocle/master/acmeChannel.js';
import { terminatingDomains, usesBroker, type TerminationDomain } from './termination.js';
import { dispatcherCaPath } from './dispatcherPaths.js';

interface EnvInstance {
  id: string; role: string; parentId?: string | null; containerName: string; wafEnabled?: boolean | null;
  domains?: Array<TerminationDomain & { id: string }> | null;
}

export const brokerEndpoint = () => `http://${API_ALIAS}:${Number(process.env.INTERNAL_PORT || 3000)}/api/delegation/cert-broker`;

const brokerDomains = (instance: EnvInstance) => terminatingDomains(instance).filter(usesBroker);

export async function dispatcherEnv(instance: EnvInstance): Promise<string[]> {
  if (!terminatingDomains(instance).length) return [];
  const env: string[] = [];
  const ca = dispatcherCaPath();
  if (ca) env.push(`LEGO_CA_CERTIFICATES=${ca}`);
  const viaBroker = brokerDomains(instance);
  const hooks = certBrokerHooks();
  if (viaBroker.length && hooks) env.push(...await hooks.dispatcherEnv(instance, viaBroker.map((d) => d.id), brokerEndpoint()));
  return env;
}

/** The Dispatcher ↔ API network its broker calls ride on — only while one of its domains uses the broker. */
export async function ensureDispatcherChannel(instance: EnvInstance): Promise<boolean> {
  return brokerDomains(instance).length ? ensureApiChannel(instance) : false; // lot C2: the broker is in the API
}

/** After a (re)deploy / config apply of an internal dispatcher (a recreated container loses its extra networks). */
export async function ensureDispatcherChannelFor(instance: { id: string; role: string; parentId: string | null }): Promise<boolean> {
  if (instance.role !== 'DISPATCHER' || !instance.parentId) return false;
  const full = await prisma.traefikInstance.findUnique({
    where: { id: instance.id },
    select: { id: true, role: true, parentId: true, containerName: true, wafEnabled: true, domains: { select: { id: true, name: true, tlsTermination: true, dispatcherCustody: true, certMode: true, certificateType: true, wildcardSans: true } } },
  }).catch((e) => { console.warn(`[DispatcherTls] channel check failed: ${(e as Error).message}`); return null; });
  return full ? ensureDispatcherChannel(full) : false;
}
