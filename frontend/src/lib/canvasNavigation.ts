// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas Lot 3 — where a (double-)clicked node leads. A node in an alert state goes
 * straight to the tab that fixes it; a healthy node opens the default view as before.
 * Pure: runtime states that live in the react-query cache (WAF status, static drift)
 * are handed in through `ctx` by the caller.
 */
import { unreachableBackends, isCertAlert, type WafRuntime, isWafDegraded } from './nodeState';
import type { LocalCheckStatus, CertCheckStatus } from '../types/models';
import { tlsDomainPath } from './tlsLinks';

export interface NavContext {
  wafRuntime?: (dispatcherId: string) => WafRuntime | undefined;
  recreateRequired?: (instanceId: string) => boolean | undefined;
}

const LOCAL_CHECK_ALERTS: ReadonlySet<LocalCheckStatus> = new Set<LocalCheckStatus>(['TXT_MISSING', 'CASCADE_LEAK', 'DNS_DOWN']);

type NodeLike = { type?: string; data: Record<string, unknown> };

function domainDestination(d: Record<string, unknown>): string {
  const base = `/domains/${d.id as string}`;
  const check = d.localCheckStatus as LocalCheckStatus | null | undefined;
  if (d.localZone && check && LOCAL_CHECK_ALERTS.has(check)) return `${base}?tab=dns`;
  const count = d._count as { routes?: number } | undefined;
  const routeCount = (d.routeCount as number | undefined) ?? count?.routes ?? (d.routes as unknown[] | undefined)?.length;
  if (routeCount === 0) return `${base}?tab=routes`;
  if (isCertAlert(d.certCheckStatus as CertCheckStatus | null | undefined)) return tlsDomainPath(d.id as string); // maison TLS: the certificate is managed there
  return base;
}

function serviceDestination(d: Record<string, unknown>): string {
  const base = `/services/${d.id as string}`;
  const backends = (d.backends as Array<{ backend?: { reachable?: boolean } | null }> | undefined) ?? [];
  if (unreachableBackends(backends).length > 0 || d.status === 'OFFLINE') return `${base}?tab=backends`;
  return base;
}

function instanceDestination(d: Record<string, unknown>, ctx: NavContext): string {
  const id = d.id as string;
  const base = `/containers/${id}`;
  if (ctx.recreateRequired?.(id) || d.configDirty === true) return `${base}?tab=config`;
  return base;
}

function wafDestination(d: Record<string, unknown>, ctx: NavContext): string {
  const id = d.dispatcherId as string;
  const runtime = ctx.wafRuntime?.(id);
  return runtime && isWafDegraded(runtime) ? `/waf/${id}?tab=config` : `/waf/${id}`;
}

/** null = nothing to open for this node (internet, service group). */
export function nodeDestination(node: NodeLike, ctx: NavContext = {}): string | null {
  switch (node.type) {
    case 'traefikNode': return instanceDestination(node.data, ctx);
    case 'wafNode': return wafDestination(node.data, ctx);
    case 'domainNode':
    case 'domainBlockNode': return domainDestination(node.data);
    case 'serviceNode': return serviceDestination(node.data);
    default: return null;
  }
}
