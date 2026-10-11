// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot 2 — the Master's dynamic config when it serves CD's certificates as
 * files (pure):
 *  - every router `tls.certResolver` (and its `domains`) is dropped → `tls: {}`: Traefik picks
 *    the certificate by SNI among the files of tls.yml (the routers otherwise unchanged);
 *  - one plain-HTTP router `/.well-known/acme-challenge/` → the cert-manager (lot CM: its HTTP-01 endpoint), at a
 *    priority above EVERY generated router (www redirects at 10000, content routes ≤ 1000,
 *    forceHttps redirects at 1/-10 and already excluding the path; the error-page catch-all at
 *    -1000) — and no middleware: lan-only / redirects are per-router, they never apply to it;
 *  - tls.yml: the certificate files, and a DEFAULT certificate for the store, so an unknown SNI
 *    gets a real certificate, never Traefik's self-signed one.
 */
import { CERT_MANAGER_ALIAS } from '../../certManager/role.js';

export const ACME_ROUTER = 'cd-acme-challenge';
export const ACME_SERVICE = 'cd-acme-challenge';
export const ACME_ROUTER_PRIORITY = 2_000_000;
/** The API's alias on the Dispatchers' networks (the lot 4 broker endpoint, dispatcherEnv.ts). */
export const API_ALIAS = 'cd-api';

type Router = { tls?: Record<string, unknown> } & Record<string, unknown>;
type Dynamic = { http?: { routers?: Record<string, Router>; services?: Record<string, unknown> }; tcp?: { routers?: Record<string, Router> } } & Record<string, unknown>;

function stripResolvers(routers: Record<string, Router> | undefined): number {
  let n = 0;
  for (const r of Object.values(routers ?? {})) {
    if (!r.tls || !('certResolver' in r.tls)) continue;
    r.tls = Object.fromEntries(Object.entries(r.tls).filter(([k]) => k !== 'certResolver' && k !== 'domains')); n++;
  }
  return n;
}

/** Mutates and returns the config. `httpEntryPoints`: the Master's plain-HTTP entry points. */
export function applyFileTls<T extends Dynamic>(config: T, httpEntryPoints: string[], port: number): T {
  stripResolvers(config.http?.routers);
  stripResolvers(config.tcp?.routers);
  if (httpEntryPoints.length === 0) return config;
  config.http ??= {};
  config.http.routers ??= {};
  config.http.services ??= {};
  config.http.routers[ACME_ROUTER] = { rule: 'PathPrefix(`/.well-known/acme-challenge/`)', entryPoints: [...httpEntryPoints], service: ACME_SERVICE, priority: ACME_ROUTER_PRIORITY };
  config.http.services[ACME_SERVICE] = { loadBalancer: { servers: [{ url: `http://${CERT_MANAGER_ALIAS}:${port}` }], passHostHeader: true } };
  return config;
}

export interface ServedFile { names: string[]; certFile: string; keyFile: string }

/**
 * The default certificate: a wildcard of the hub zone when there is one (it covers most of the
 * edge), else the certificate with the most names, ties broken by name — deterministic.
 */
export function pickDefault(files: ServedFile[], hubZone: string | null): ServedFile | null {
  if (files.length === 0) return null;
  const hub = hubZone ? files.find((f) => f.names.includes(`*.${hubZone}`)) : undefined;
  return hub ?? [...files].sort((a, b) => b.names.length - a.names.length || a.names.join(',').localeCompare(b.names.join(',')))[0];
}

/** tls.yml content (the `tls` section only: the generated routers live in generated.yml). */
export function buildTlsFile(files: ServedFile[], hubZone: string | null): Record<string, unknown> {
  const def = pickDefault(files, hubZone);
  return {
    tls: {
      certificates: files.map((f) => ({ certFile: f.certFile, keyFile: f.keyFile })),
      ...(def ? { stores: { default: { defaultCertificate: { certFile: def.certFile, keyFile: def.keyFile } } } } : {}),
    },
  };
}
