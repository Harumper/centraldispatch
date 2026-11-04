// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — the container env of a Dispatcher terminating TLS (empty for every other instance):
 * LEGO_CA_CERTIFICATES when the ACME server has a private CA (CERTS_ACME_CA_FILE). Lot D2: no broker
 * identity any more (nor the Dispatcher ↔ API channel its calls rode on) — the broker is gone.
 * No DNS provider credential ever reaches a Dispatcher: CD writes the TXT records for it.
 */
import { terminatingDomains, type TerminationDomain } from './termination.js';
import { dispatcherCaPath } from './dispatcherPaths.js';

interface EnvInstance {
  id: string; role: string; parentId?: string | null; containerName: string; wafEnabled?: boolean | null;
  domains?: Array<TerminationDomain & { id: string }> | null;
}

export async function dispatcherEnv(instance: EnvInstance): Promise<string[]> {
  if (!terminatingDomains(instance).length) return [];
  const env: string[] = [];
  const ca = dispatcherCaPath();
  if (ca) env.push(`LEGO_CA_CERTIFICATES=${ca}`);
  return env;
}
