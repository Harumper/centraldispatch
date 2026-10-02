// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas interactive, actionable panel — where the panel's links lead. Pure helpers so the
 * destinations are testable without rendering; the `?tab=` deep links are the ones the
 * detail pages already accept (Lot 3).
 */
import type { StatsSelection } from './nodeStats';
import type { EdgeFlowSelection } from '../../stores/canvasEdgeFlow';

export interface PanelLink { key: 'instance' | 'logs' | 'domain' | 'service'; href: string }

/** Container panel: the entity page and its logs (WAF: the events tab of the WAF page). */
export function containerLinks(sel: StatsSelection): { page: string; logs: string } {
  if (sel.target === 'waf') return { page: `/waf/${sel.instanceId}`, logs: `/waf/${sel.instanceId}?tab=events` };
  return { page: `/containers/${sel.instanceId}`, logs: `/containers/${sel.instanceId}?tab=logs` };
}

/** Recreate (B4) exists for Traefik containers only; the WAF has its own deploy/redeploy on its page. */
export function canRecreate(sel: StatsSelection): boolean {
  return sel.target === 'traefik';
}

/** Flow panel: the domain's routes tab (the flow IS its routing), the service page, the instance carrying the hop. */
export function flowLinks(sel: EdgeFlowSelection): PanelLink[] {
  const out: PanelLink[] = [];
  if (sel.links.domainId) out.push({ key: 'domain', href: `/domains/${sel.links.domainId}?tab=routes` });
  if (sel.links.serviceId) out.push({ key: 'service', href: `/services/${sel.links.serviceId}?tab=routes` });
  if (sel.links.instanceId) out.push({ key: 'instance', href: `/containers/${sel.links.instanceId}` });
  return out;
}
