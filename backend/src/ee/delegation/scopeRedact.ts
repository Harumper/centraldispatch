// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation — what a CLIENT gets back from a scoped read. The query is already filtered
 * (utils/scope.ts); this removes what the perimeter alone does not: admin infrastructure and
 * secrets on in-scope rows, nested rows shared with another perimeter, and the parent Master,
 * reduced to a silhouette. Applied only when a scope is set; other roles get the raw rows.
 */
import prisma from '../../config/database.js';
import { visibleIds, type Scope } from '../../utils/scope.js';

/** Keys never sent to a client, at any depth. Add a key here when a model gains infra/secret data. */
export const CLIENT_HIDDEN_KEYS = new Set([
  'basicAuth', // route credential hash
  'customConfig', 'config', // instance raw Traefik config (other perimeters' routers, ACME email)
  'wafExclusions', 'wafContainerName', 'dockerNetwork', 'externalNetworks', // instance infra
  'dnsCredential', 'dnsCredentialId', 'acmeCredential', 'acmeCredentialId', // shared DNS credentials
  'dynHost', // server public IP updater (admin infra)
]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype;
}

/** Deep copy without CLIENT_HIDDEN_KEYS (Dates and other non-plain values are kept as is). */
export function redactDeep<T>(value: T): T {
  if (Array.isArray(value)) return value.map(redactDeep) as T;
  if (!isPlainObject(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) if (!CLIENT_HIDDEN_KEYS.has(k)) out[k] = redactDeep(v);
  return out as T;
}

export interface Silhouette { id: string; role: string; silhouette: true }
export const silhouette = (i: { id: string; role: string }): Silhouette => ({ id: i.id, role: i.role, silhouette: true });

type InstanceRow = { id: string; parentId?: string | null; children?: Array<{ id: string }>; parent?: { id: string; role: string } | null } & Record<string, unknown>;

function instanceView(i: InstanceRow, granted: Set<string>): Record<string, unknown> {
  const view = redactDeep(i) as Record<string, unknown>;
  if (i.children) view.children = redactDeep(i.children.filter((c) => granted.has(c.id)));
  if (i.parent !== undefined) view.parent = i.parent ? silhouette(i.parent) : null;
  return view;
}

/** Granted instances (children limited to granted ones) + their non-granted parents as silhouettes. */
export async function clientInstanceList(rows: InstanceRow[], scope: Scope): Promise<unknown[]> {
  const granted = new Set(scope.instanceIds);
  const parentIds = [...new Set(rows.map((r) => r.parentId).filter((p): p is string => !!p && !granted.has(p)))];
  const parents = parentIds.length
    ? await prisma.traefikInstance.findMany({ where: { id: { in: parentIds } }, select: { id: true, role: true } })
    : [];
  return [...rows.map((r) => instanceView(r, granted)), ...parents.map(silhouette)];
}

export function clientInstance(row: InstanceRow, scope: Scope): Record<string, unknown> {
  return instanceView(row, new Set(scope.instanceIds));
}

type WithBackends = { backends?: Array<{ backendId: string }>; _count?: Record<string, number> } & Record<string, unknown>;

/** Drops the backend links of a service that point to a backend shared with another perimeter. */
function serviceView(s: WithBackends, backends: Set<string>): Record<string, unknown> {
  const view = redactDeep(s) as Record<string, unknown>;
  if (!s.backends) return view;
  const kept = s.backends.filter((b) => backends.has(b.backendId));
  view.backends = redactDeep(kept);
  if (s._count && 'backends' in s._count) view._count = { ...s._count, backends: kept.length };
  return view;
}

export async function clientServices<T extends WithBackends>(req: object, scope: Scope, rows: T[]): Promise<unknown[]> {
  const backends = await visibleIds(req, scope, 'backend');
  return rows.map((s) => serviceView(s, backends));
}

/** Routes keep their service only when that service is visible (exclusive), with visible backends only. */
export async function clientRoutes<T extends { service?: (WithBackends & { id: string }) | null } & Record<string, unknown>>(
  req: object, scope: Scope, rows: T[]
): Promise<unknown[]> {
  if (!rows.some((r) => r.service)) return redactDeep(rows);
  const [services, backends] = await Promise.all([visibleIds(req, scope, 'service'), visibleIds(req, scope, 'backend')]);
  return rows.map((r) => {
    const view = redactDeep(r) as Record<string, unknown>;
    if (r.service) view.service = services.has(r.service.id) ? serviceView(r.service, backends) : null;
    return view;
  });
}
