// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — the dynamic config of a Dispatcher terminating TLS, after the generic generation (which
 * already gives its routes TLS routers on the terminating entry point, lan-only on them — the real
 * client arrives through PROXY protocol — and http→https redirects excluding the ACME path):
 *  - the www/apex redirect's HTTPS router takes the domain's Dispatcher TLS;
 *  - branded errors move here with the TLS: `cd-errors` (5xx) on its HTTPS content routers, and an
 *    HTTPS catch-all for a host of the domain no route serves (`tls: {}` — never an issuance);
 *  - CENTRAL custody: tls.certificates = CD's files in its own /certs.
 * `finishDynamicConfig` is the single post-generation step of every instance (lot 2 Master files
 * mode, then this).
 */
import { domainSlug } from '../naming.js';
import { CATCH_ALL_PRIORITY, ERRORS_ALL_MW, ERRORS_MW, ERRORS_SERVICE } from '../errorPagesConfig.js';
import { withMasterFileTls, inEffect } from '../../certSocle/master/masterTls.js';
import { dispatcherRouterTls, terminatingDomains, terminatingEntryPoints, type TerminationDomain } from './termination.js';
import { dispatcherServedFiles, type CertsInstance } from './dispatcherCerts.js';
import type { ServedFile } from '../../certSocle/master/fileTls.js';

type Router = { rule?: string; entryPoints?: string[]; tls?: Record<string, unknown>; middlewares?: string[]; [k: string]: unknown };
type Dynamic = { http?: { routers?: Record<string, Router>; services?: Record<string, unknown> }; tls?: unknown; [k: string]: unknown };
type DispatcherLike = CertsInstance & { entryPoints?: Array<{ name: string; port: number; routingMode: string }> | null };

function brandErrors(http: NonNullable<Dynamic['http']>, eps: string[]): void {
  if (!http.services?.[ERRORS_SERVICE]) return; // no Master error-page container to brand with
  for (const r of Object.values(http.routers ?? {})) {
    if (!r.tls || !r.entryPoints?.some((e) => eps.includes(e))) continue;
    if (r.middlewares?.some((m) => m.includes('redirect') || m === ERRORS_ALL_MW || m === ERRORS_MW)) continue;
    r.middlewares = [...(r.middlewares ?? []), ERRORS_MW];
  }
  http.routers = { ...(http.routers ?? {}), 'cd-catch-all-https': {
    rule: 'PathPrefix(`/`) && !PathPrefix(`/.well-known/acme-challenge/`)', service: ERRORS_SERVICE, entryPoints: eps, priority: CATCH_ALL_PRIORITY, tls: {},
  } };
}

/** Pure: the Dispatcher additions, given the files CD serves it (CENTRAL). */
export function applyDispatcherTls<T extends object>(config: T, instance: DispatcherLike, served: ServedFile[]): T {
  const domains = terminatingDomains(instance) as Array<TerminationDomain & { name: string }>;
  if (!domains.length) return config;
  const c = config as Dynamic;
  c.http = c.http ?? { routers: {} };
  for (const d of domains) {
    const www = c.http.routers?.[`redirect-www-${domainSlug(d.name)}-https`];
    if (www) www.tls = dispatcherRouterTls(d);
  }
  brandErrors(c.http, terminatingEntryPoints(instance));
  if (served.length) c.tls = { certificates: served.map((f) => ({ certFile: f.certFile, keyFile: f.keyFile })) };
  return config;
}

type Settings = Parameters<typeof withMasterFileTls>[2];

/** Every instance's dynamic config after generation: Master files mode (lot 2), Dispatcher TLS (lot 5). */
export async function finishDynamicConfig<T extends object>(config: T, instance: DispatcherLike & Parameters<typeof withMasterFileTls>[1], settings: Settings): Promise<T> {
  const served = terminatingDomains(instance).length ? await dispatcherServedFiles(instance) : [];
  const effective = instance.role === 'MASTER' && typeof instance.containerName === 'string' ? await inEffect(instance.containerName, settings) : settings; // lot C1
  return withMasterFileTls(applyDispatcherTls(config, instance, served), instance, effective);
}
