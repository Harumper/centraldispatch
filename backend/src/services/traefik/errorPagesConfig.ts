// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Branded error pages in the generated dynamic config (the page itself: errorPages/).
 *  - MASTER: a catch-all router (priority far below every domain router — those use 1 / -10)
 *    sends any host/path no router matches to the error page (404 « site not found »), and the
 *    `cd-errors` middleware brands 5xx on its content routers — to the dispatchers AND the routes
 *    it serves itself. 4xx are NOT replaced by default: a backend API's 404/400/401 body must reach
 *    its clients (JSON, auth challenges); a route that opted in gets `cd-errors-all` instead.
 *  - INTERNAL DISPATCHER: the same catch-all for a host under a managed domain it has no route
 *    for (branded 404), and `cd-errors-all` (400-599) on the routes that opted in (« brand all
 *    errors », meant for websites only).
 * Safety: the catch-all never claims /.well-known/acme-challenge/ (Traefik's internal ACME router
 * outranks it anyway) and carries `tls: {}` WITHOUT certResolver — an arbitrary Host must never
 * trigger an ACME issuance.
 */
import type { DynamicConfigMutable } from './dynamicConfigGenerator.js';
import { PASSTHROUGH_HTTP_PREFIX } from './dispatcherTls/masterPassthrough.js';

export const ERRORS_SERVICE = 'cd-errors';
export const ERRORS_MW = 'cd-errors';
export const ERRORS_ALL_MW = 'cd-errors-all';
export const CATCH_ALL_PRIORITY = -1000;
const ACME_EXCLUSION = ' && !PathPrefix(`/.well-known/acme-challenge/`)';

/** The error-page container of a Master (errorPagesContainer.ts). */
export const errorPagesContainerName = (masterContainerName: string) => `${masterContainerName}-errors`;

function declare(config: DynamicConfigMutable, masterContainerName: string): void {
  config.http.services[ERRORS_SERVICE] = { loadBalancer: { servers: [{ url: `http://${errorPagesContainerName(masterContainerName)}:8080` }] } };
  config.http.middlewares[ERRORS_MW] = { errors: { status: ['500-599'], service: ERRORS_SERVICE, query: '/__cd_error/{status}' } };
}

/** « brand all errors » (400-599) on the routers of the routes that opted in — websites only. */
function brandAll(config: DynamicConfigMutable, routers: string[]): void {
  if (routers.length === 0) return;
  config.http.middlewares[ERRORS_ALL_MW] = { errors: { status: ['400-599'], service: ERRORS_SERVICE, query: '/__cd_error/{status}' } };
  for (const name of routers) {
    const router = config.http.routers[name];
    if (router) router.middlewares = [...(router.middlewares ?? []), ERRORS_ALL_MW];
  }
}

function catchAll(config: DynamicConfigMutable, entryPoints: string[], tls: boolean): void {
  if (entryPoints.length === 0) return;
  config.http.routers[`cd-catch-all-${tls ? 'https' : 'http'}`] = {
    rule: `PathPrefix(\`/\`)${ACME_EXCLUSION}`, service: ERRORS_SERVICE, entryPoints, priority: CATCH_ALL_PRIORITY,
    ...(tls ? { tls: {} } : {}),
  };
}

/** MASTER: catch-all + 5xx on every content router (dispatchers and its own routes); opted-in routes brand all. */
export function addMasterErrorPages(config: DynamicConfigMutable, masterContainerName: string, ep: { httpEntryPoints: string[]; httpsEntryPoints: string[] }, brandAllRouters: string[] = []): void {
  declare(config, masterContainerName);
  for (const [name, router] of Object.entries(config.http.routers)) {
    // a redirect router answers 30x itself; an opted-in route gets the 400-599 one below; a domain
    // terminated by its Dispatcher (lot 5) is branded there
    if (router.middlewares?.some((m) => m.includes('redirect')) || brandAllRouters.includes(name) || name.startsWith(PASSTHROUGH_HTTP_PREFIX)) continue;
    router.middlewares = [...(router.middlewares ?? []), ERRORS_MW];
  }
  brandAll(config, brandAllRouters);
  catchAll(config, ep.httpEntryPoints, false);
  catchAll(config, ep.httpsEntryPoints, true);
}

/** Entry point: the Master (edge) and its internal dispatchers get error pages; nothing else (a standalone instance has no errors container). */
export function addErrorPages(
  config: DynamicConfigMutable,
  instance: { role: string; parentId: string | null; containerName?: unknown; parent?: unknown },
  ep: { httpEntryPoints: string[]; httpsEntryPoints: string[] },
  brandAllRouters: string[],
): void {
  if (instance.role === 'MASTER') return addMasterErrorPages(config, String(instance.containerName), ep, brandAllRouters);
  const parent = (instance.parent as { containerName?: string } | null | undefined)?.containerName;
  if (instance.role === 'DISPATCHER' && instance.parentId && parent) addDispatcherErrorPages(config, parent, ep.httpEntryPoints, brandAllRouters);
}

/** INTERNAL DISPATCHER: catch-all for its unknown hosts + `cd-errors-all` for the opted-in routers. */
export function addDispatcherErrorPages(config: DynamicConfigMutable, masterContainerName: string, httpEntryPoints: string[], brandAllRouters: string[]): void {
  declare(config, masterContainerName);
  brandAll(config, brandAllRouters);
  catchAll(config, httpEntryPoints.length ? httpEntryPoints : ['web'], false);
}
