// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Docker guard (containment lot E2) — the Docker Engine endpoints CentralDispatch calls, and nothing else. Derived from
 * the code's real use of dockerode (recon E): ping / version / info, containers (list, inspect, logs, stats, top, create,
 * start, stop, restart, kill, wait, rename, remove, exec), exec (start, inspect), images (inspect, pull), networks (list,
 * inspect, create, connect, disconnect, remove). Anything else — archive (PUT/GET), update, commit, attach, export, build,
 * load, plugins, swarm, volumes, secrets… — is not CentralDispatch's and is refused (journalled in audit mode). PURE.
 */
export type Endpoint =
  | 'ping' | 'version' | 'info'
  | 'containers.list' | 'containers.inspect' | 'containers.logs' | 'containers.stats' | 'containers.top'
  | 'containers.create' | 'containers.start' | 'containers.stop' | 'containers.restart' | 'containers.kill'
  | 'containers.wait' | 'containers.rename' | 'containers.remove' | 'containers.exec'
  | 'exec.start' | 'exec.inspect' | 'exec.resize'
  | 'images.inspect' | 'images.pull'
  | 'networks.list' | 'networks.inspect' | 'networks.create' | 'networks.connect' | 'networks.disconnect' | 'networks.remove';

export interface Classified { endpoint: Endpoint | null; path: string; id?: string }

const ID = '([^/?]+)';
const ROUTES: Array<[string, RegExp, Endpoint]> = [
  ['GET', /^\/_ping$/, 'ping'], ['HEAD', /^\/_ping$/, 'ping'], ['GET', /^\/version$/, 'version'], ['GET', /^\/info$/, 'info'],
  ['GET', /^\/containers\/json$/, 'containers.list'],
  ['POST', /^\/containers\/create$/, 'containers.create'],
  ['GET', new RegExp(`^/containers/${ID}/json$`), 'containers.inspect'],
  ['GET', new RegExp(`^/containers/${ID}/logs$`), 'containers.logs'],
  ['GET', new RegExp(`^/containers/${ID}/stats$`), 'containers.stats'],
  ['GET', new RegExp(`^/containers/${ID}/top$`), 'containers.top'],
  ['POST', new RegExp(`^/containers/${ID}/start$`), 'containers.start'],
  ['POST', new RegExp(`^/containers/${ID}/stop$`), 'containers.stop'],
  ['POST', new RegExp(`^/containers/${ID}/restart$`), 'containers.restart'],
  ['POST', new RegExp(`^/containers/${ID}/kill$`), 'containers.kill'],
  ['POST', new RegExp(`^/containers/${ID}/wait$`), 'containers.wait'],
  ['POST', new RegExp(`^/containers/${ID}/rename$`), 'containers.rename'],
  ['DELETE', new RegExp(`^/containers/${ID}$`), 'containers.remove'],
  ['POST', new RegExp(`^/containers/${ID}/exec$`), 'containers.exec'],
  ['POST', new RegExp(`^/exec/${ID}/start$`), 'exec.start'],
  ['GET', new RegExp(`^/exec/${ID}/json$`), 'exec.inspect'],
  ['POST', new RegExp(`^/exec/${ID}/resize$`), 'exec.resize'],
  ['GET', /^\/images\/(.+)\/json$/, 'images.inspect'], // a reference may hold slashes and a digest
  ['POST', /^\/images\/create$/, 'images.pull'],
  ['GET', /^\/networks$/, 'networks.list'],
  ['POST', /^\/networks\/create$/, 'networks.create'],
  ['GET', new RegExp(`^/networks/${ID}$`), 'networks.inspect'],
  ['POST', new RegExp(`^/networks/${ID}/connect$`), 'networks.connect'],
  ['POST', new RegExp(`^/networks/${ID}/disconnect$`), 'networks.disconnect'],
  ['DELETE', new RegExp(`^/networks/${ID}$`), 'networks.remove'],
];

/** The API path without its version prefix (`/v1.47/containers/json?all=1` → `/containers/json`). */
export function normalizePath(url: string): string {
  const pathOnly = url.split('?')[0] ?? '';
  let p = pathOnly.replace(/^\/v\d+(\.\d+)?(?=\/)/, '');
  try { p = decodeURIComponent(p); } catch { /* left as is: an undecodable path matches nothing */ }
  return p.replace(/\/{2,}/g, '/');
}

export function classify(method: string, url: string): Classified {
  const path = normalizePath(url);
  if (path.split('/').includes('..')) return { endpoint: null, path };
  for (const [m, re, endpoint] of ROUTES) {
    if (m !== method.toUpperCase()) continue;
    const hit = re.exec(path);
    if (hit) return { endpoint, path, ...(hit[1] ? { id: hit[1] } : {}) };
  }
  return { endpoint: null, path };
}

/** The endpoints whose JSON body the content policy reads (lot E3) — the guard buffers only these. */
export const INSPECTED_BODIES: ReadonlySet<Endpoint> = new Set(['containers.create', 'containers.exec', 'networks.create', 'networks.connect']);
