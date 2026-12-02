// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The generated dynamic config minus the branded error pages (errorPagesConfig.ts): its service,
 * middlewares, catch-all routers, and the middleware appended to routers. Lets the frozen ACME
 * baseline keep proving that ACME/TLS output is untouched while error pages are added on top.
 */
import { ERRORS_SERVICE, ERRORS_MW, ERRORS_ALL_MW } from '../../src/services/traefik/errorPagesConfig.js';

type Http = { routers: Record<string, { middlewares?: string[] }>; services: Record<string, unknown>; middlewares: Record<string, unknown> };

export function withoutErrorPages<T>(dynamic: T): T {
  const copy = JSON.parse(JSON.stringify(dynamic)) as { http?: Http };
  const http = copy.http;
  if (!http) return copy as T;
  delete http.services[ERRORS_SERVICE];
  delete http.middlewares[ERRORS_MW];
  delete http.middlewares[ERRORS_ALL_MW];
  for (const name of Object.keys(http.routers)) {
    if (name.startsWith('cd-catch-all-')) { delete http.routers[name]; continue; }
    const r = http.routers[name];
    if (!r.middlewares) continue;
    r.middlewares = r.middlewares.filter((m) => m !== ERRORS_MW && m !== ERRORS_ALL_MW);
    if (r.middlewares.length === 0) delete r.middlewares;
  }
  return copy as T;
}
