// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — the static config of a Dispatcher terminating TLS (a no-op for every other instance):
 *  - a terminating entry point (:443 unless its rows define an HTTPS one) accepting PROXY protocol
 *    from private ranges only — the Master wraps the passed-through stream, so the Dispatcher sees
 *    the real client; it publishes no host port (reachable on its cd-ctrl network only);
 *  - its own ACME resolvers, for the ISOLATED domains (the key is born here, in /letsencrypt):
 *    `cd-broker` = DNS-01 through CD's broker (lego httpreq, Pro), `letsencrypt-http` = HTTP-01 on
 *    its web entry point (the Master hands it the domain's :80). CENTRAL domains need none.
 * The ACME server is the certificate socle's (CERTS_ACME_DIRECTORY, Let's Encrypt STAGING unless
 * set to `production`) — lot C2: production when the Master issues from production (directoryFor). Test-bench knobs: CERTS_ACME_DNS_RESOLVERS (comma list) and
 * CERTS_ACME_DNS_SKIP_ANS=1 (no authoritative-nameserver check — a mock DNS like challtestsrv).
 */
import { directoryFor } from '../../certSocle/directoryGuard.js';
import { HTTP_RESOLVER, HTTP_ACME_STORAGE } from '../acmeModes.js';
import { TRUSTED_PRIVATE_RANGES, respondingTimeouts } from '../entryPointsConfig.js';
import { BROKER_ACME_STORAGE, BROKER_RESOLVER, DISPATCHER_HTTPS_PORT, terminatingDomains, terminatingEntryPoints, usesBroker, type TerminationDomain } from './termination.js';

interface StaticLike { entryPoints: Record<string, Record<string, unknown>>; certificatesResolvers?: Record<string, unknown>; [k: string]: unknown }
interface StaticInstance {
  name?: string; role: string; parentId?: string | null; wafEnabled?: boolean | null;
  domains?: TerminationDomain[] | null;
  entryPoints?: Array<{ name: string; port: number; routingMode: string }> | null;
  config?: { acmeEmail?: string | null } | null;
}
type Settings = { acmeEmail?: string | null; acmeServer?: string | null; dnsResolvers?: string[] | null; dnsDelayBeforeCheck?: number | null } | null | undefined;

function brokerChallenge(settings: Settings): Record<string, unknown> {
  const envResolvers = (process.env.CERTS_ACME_DNS_RESOLVERS ?? '').split(',').map((r) => r.trim()).filter(Boolean);
  const propagation: Record<string, unknown> = { delayBeforeChecks: `${settings?.dnsDelayBeforeCheck || 30}s` };
  if (process.env.CERTS_ACME_DNS_SKIP_ANS === '1') { propagation.disableANSChecks = true; propagation.delayBeforeChecks = '0s'; }
  return {
    provider: 'httpreq',
    resolvers: envResolvers.length ? envResolvers : settings?.dnsResolvers?.length ? settings.dnsResolvers : ['8.8.8.8:53', '1.1.1.1:53'],
    propagation,
  };
}

function resolvers(instance: StaticInstance, domains: TerminationDomain[], settings: Settings): Record<string, unknown> | null {
  const isolated = domains.filter((d) => d.dispatcherCustody !== 'CENTRAL');
  if (!isolated.length) return null;
  const email = instance.config?.acmeEmail || settings?.acmeEmail || null;
  if (!email) { console.warn(`[DispatcherTls] ${instance.name}: no ACME email — its isolated domains get no certificate`); return null; }
  const caServer = directoryFor(settings); // lot C2: never STAGING where the Master issues from production
  const web = (instance.entryPoints ?? []).find((e) => e.routingMode === 'HTTP')?.name || 'web';
  const out: Record<string, unknown> = {};
  if (isolated.some((d) => !usesBroker(d))) out[HTTP_RESOLVER] = { acme: { email, storage: HTTP_ACME_STORAGE, caServer, httpChallenge: { entryPoint: web } } };
  if (isolated.some(usesBroker)) out[BROKER_RESOLVER] = { acme: { email, storage: BROKER_ACME_STORAGE, caServer, dnsChallenge: brokerChallenge(settings) } };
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
