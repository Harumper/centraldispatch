// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — the static config of a Dispatcher terminating TLS (a no-op for every other instance):
 *  - a terminating entry point (:443 unless its rows define an HTTPS one) accepting PROXY protocol
 *    from private ranges only — the Master wraps the passed-through stream, so the Dispatcher sees
 *    the real client; it publishes no host port (reachable on its cd-ctrl network only);
 *  - its own ACME resolver, for the ISOLATED domains (the key is born here, in /letsencrypt):
 *    `letsencrypt-http` = HTTP-01 on its web entry point (the Master hands it the domain's :80). CENTRAL
 *    domains need none. Lot D2: the `cd-broker` DNS-01 resolver is gone with the broker.
 * The ACME server is the certificate socle's (CERTS_ACME_DIRECTORY, Let's Encrypt STAGING unless
 * set to `production`) — lot C2: production when the Master issues from production (directoryFor).
 */
import { directoryFor } from '../../certSocle/directoryGuard.js';
import { HTTP_RESOLVER, HTTP_ACME_STORAGE } from '../acmeModes.js';
import { TRUSTED_PRIVATE_RANGES, respondingTimeouts } from '../entryPointsConfig.js';
import { DISPATCHER_HTTPS_PORT, terminatingDomains, terminatingEntryPoints, type TerminationDomain } from './termination.js';

interface StaticLike { entryPoints: Record<string, Record<string, unknown>>; certificatesResolvers?: Record<string, unknown>; [k: string]: unknown }
interface StaticInstance {
  name?: string; role: string; parentId?: string | null; wafEnabled?: boolean | null;
  domains?: TerminationDomain[] | null;
  entryPoints?: Array<{ name: string; port: number; routingMode: string }> | null;
  config?: { acmeEmail?: string | null } | null;
}
type Settings = { acmeEmail?: string | null; acmeServer?: string | null; dnsResolvers?: string[] | null; dnsDelayBeforeCheck?: number | null } | null | undefined;

function resolvers(instance: StaticInstance, domains: TerminationDomain[], settings: Settings): Record<string, unknown> | null {
  const isolated = domains.filter((d) => d.dispatcherCustody !== 'CENTRAL');
  if (!isolated.length) return null;
  const email = instance.config?.acmeEmail || settings?.acmeEmail || null;
  if (!email) { console.warn(`[DispatcherTls] ${instance.name}: no ACME email — its isolated domains get no certificate`); return null; }
  const caServer = directoryFor(settings); // lot C2: never STAGING where the Master issues from production
  const web = (instance.entryPoints ?? []).find((e) => e.routingMode === 'HTTP')?.name || 'web';
  const out: Record<string, unknown> = {};
  out[HTTP_RESOLVER] = { acme: { email, storage: HTTP_ACME_STORAGE, caServer, httpChallenge: { entryPoint: web } } }; // isolated is non-empty here
  return out;
}

export function withDispatcherStatic<T extends object>(config: T, instance: StaticInstance, settings: Settings): T {
  const domains = terminatingDomains(instance);
  if (!domains.length) return config;
  const c = config as unknown as StaticLike;
  for (const ep of terminatingEntryPoints(instance)) {
    const row = c.entryPoints[ep];
    c.entryPoints[ep] = { ...(row ?? { address: `:${DISPATCHER_HTTPS_PORT}`, transport: respondingTimeouts() }), proxyProtocol: { trustedIPs: [...TRUSTED_PRIVATE_RANGES] } };
  }
  const r = resolvers(instance, domains, settings);
  if (r) c.certificatesResolvers = { ...(c.certificatesResolvers ?? {}), ...r };
  return config;
}
