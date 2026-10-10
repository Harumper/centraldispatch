// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — the Dispatcher cran: a domain may end its public TLS on its DISPATCHER instead of the
 * Master (Domain.tlsTermination). The Master then passes the TLS stream through by SNI (no key on
 * the Master), and the Dispatcher terminates on its own :443, behind PROXY protocol, with its L7
 * (lan-only, forceHttps, www/apex, branded errors). Two custodies:
 *  - ISOLATED (default): the key is born on the Dispatcher — DNS-01 through CD's broker when the
 *    Pro broker is available (ee/delegation), otherwise HTTP-01 by the Dispatcher itself;
 *  - CENTRAL: CD issues (certificate socle) and materializes the key in the Dispatcher's own
 *    certificate directory, restricted to its domains.
 * Only an INTERNAL dispatcher (one behind a Master) can terminate: anywhere else the field is inert.
 * Pure predicates and names, shared by the Master and Dispatcher generators.
 */
import { certBrokerHooks } from '../../../eeRegistry.js';
import { isDelegationEnabled } from '../../../utils/features.js';
import { HTTP_RESOLVER } from '../acmeModes.js';

/** The terminating entry point a Dispatcher gets (unless its rows define an HTTPS one). */
export const TERMINATING_EP = 'websecure';
export const DISPATCHER_HTTPS_PORT = 443;
/** DNS-01 through CD's broker (lego httpreq) — ISOLATED custody with the Pro broker. */
export const BROKER_RESOLVER = 'cd-broker';
export const BROKER_ACME_STORAGE = '/letsencrypt/acme-broker.json';

export interface TerminationDomain {
  name?: string;
  tlsTermination?: string | null;
  dispatcherCustody?: string | null;
  certMode?: string | null;
  wildcardSans?: string[] | null;
  certificateType?: string | null;
}
interface InstanceLike {
  role: string;
  /** A WAF sits between the Master and the Dispatcher on plain HTTP: a passthrough would bypass it. */
  wafEnabled?: boolean | null;
  parentId?: string | null;
  domains?: TerminationDomain[] | null;
  entryPoints?: Array<{ name: string; port?: number; routingMode: string }> | null;
}

const internalDispatcher = (i: InstanceLike) => i.role === 'DISPATCHER' && !!i.parentId;

/** Does a child dispatcher (behind a Master) terminate this domain? Never behind a WAF, never without a certificate. */
export const childTerminates = (child: { wafEnabled?: boolean | null }, domain: TerminationDomain): boolean =>
  domain.tlsTermination === 'DISPATCHER' && domain.certificateType !== 'NONE' && !child.wafEnabled;

/** Does `domain` end its public TLS on `instance` (an internal dispatcher)? */
export const terminatesAtDispatcher = (instance: InstanceLike, domain: TerminationDomain): boolean =>
  internalDispatcher(instance) && childTerminates(instance, domain);

/** The historical case: an internal dispatcher receiving plain HTTP from its Master for this domain. */
export const plainBehindMaster = (instance: InstanceLike, domain: TerminationDomain): boolean =>
  internalDispatcher(instance) && !terminatesAtDispatcher(instance, domain);

export const terminatingDomains = <D extends TerminationDomain>(instance: InstanceLike & { domains?: D[] | null }): D[] =>
  (instance.domains ?? []).filter((d) => terminatesAtDispatcher(instance, d)) as D[];

export const isTerminatingDispatcher = (instance: InstanceLike): boolean => terminatingDomains(instance).length > 0;

/** The Pro broker is part of this edition AND switched on. */
export const brokerAvailable = (): boolean => certBrokerHooks() !== null && isDelegationEnabled();

/** Does this domain get its certificate from the broker (ISOLATED + DNS_WILDCARD + broker)? */
export const usesBroker = (domain: TerminationDomain): boolean =>
  domain.dispatcherCustody !== 'CENTRAL' && domain.certMode !== 'HTTP_PER_HOST' && brokerAvailable();

/** The HTTPS entry point(s) of a terminating Dispatcher: its HTTPS rows, else `websecure`. */
export function terminatingEntryPoints(instance: InstanceLike): string[] {
  const rows = (instance.entryPoints ?? []).filter((e) => e.routingMode === 'HTTPS').map((e) => e.name);
  return rows.length ? rows : [TERMINATING_EP];
}

/** The port the Master passes the TLS stream to. */
export const dispatcherHttpsPort = (child: InstanceLike): number =>
  (child.entryPoints ?? []).find((e) => e.routingMode === 'HTTPS')?.port ?? DISPATCHER_HTTPS_PORT;

/** HTTPS entry points for a domain's routers on this instance (a terminating domain gets the Dispatcher's). */
export const httpsEntryPointsFor = (instance: InstanceLike, domain: TerminationDomain, httpsEntryPoints: string[]): string[] =>
  terminatesAtDispatcher(instance, domain) ? terminatingEntryPoints(instance) : httpsEntryPoints;

/** The router TLS of a domain terminated by its Dispatcher. */
export function dispatcherRouterTls(domain: TerminationDomain & { name: string }): Record<string, unknown> {
  if (domain.dispatcherCustody === 'CENTRAL') return {}; // the Dispatcher's tls.certificates (CD's files)
  if (usesBroker(domain)) {
    return { certResolver: BROKER_RESOLVER, domains: [{ main: domain.name, sans: [`*.${domain.name}`, ...(domain.wildcardSans ?? [])] }] };
  }
  return { certResolver: HTTP_RESOLVER }; // HTTP-01 by the Dispatcher, one certificate per Host() router
}

/** Prisma: a domain whose TLS ends on its (internal, WAF-less) Dispatcher — the same rule as `terminatesAtDispatcher`. */
export const TERMINATED_BY_DISPATCHER_WHERE = { tlsTermination: 'DISPATCHER', certificateType: { not: 'NONE' }, traefik: { role: 'DISPATCHER', parentId: { not: null }, wafEnabled: false } } as const;
/** Prisma: the Dispatcher-terminated domains whose certificates CD issues and holds (CENTRAL custody). */
export const CENTRAL_DISPATCHER_WHERE = { ...TERMINATED_BY_DISPATCHER_WHERE, dispatcherCustody: 'CENTRAL' } as const;
