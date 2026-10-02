// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Card health — ONE rule for the domain / instance list and grid cards.
 *
 * Level 1 only: every signal comes from the list payload the pages already
 * fetch (no extra API call). Service health and certificate state are
 * deliberately NOT here (level 2/3): a Let's Encrypt domain never gets an
 * implicit "green because we assume the cert is fine".
 *
 * Rendering is a 4px left stripe + the status dot on the icon; the card
 * background stays neutral so the existing badges remain readable.
 */

export type HealthLevel = 'red' | 'yellow' | 'green' | 'gray';

export type HealthReason =
  | 'sync_failed' | 'unassigned' | 'dynhost_error' | 'no_routes'
  | 'instance_error' | 'config_dirty' | 'not_deployed' | 'stopped';

export interface CardHealth {
  level: HealthLevel;
  reasons: HealthReason[];
}

/** English fallbacks for the `common:health.*` i18n keys. */
export const HEALTH_REASON_LABELS: Record<HealthReason, string> = {
  sync_failed: 'DNS sync failed',
  unassigned: 'Routes defined but no Traefik instance assigned',
  dynhost_error: 'DynHost update failed',
  no_routes: 'No routes — nothing to monitor',
  instance_error: 'Container is down',
  config_dirty: 'Configuration not applied yet',
  not_deployed: 'Not deployed',
  stopped: 'Stopped',
};

interface DomainForHealth {
  syncStatus: string;
  traefik?: { id: string } | null;
  traefikId?: string | null;
  _count?: { routes?: number };
  routes?: unknown[];
  dynHost?: { enabled: boolean; lastError?: string | null } | null;
}

interface InstanceForHealth {
  status: string;
  configDirty?: boolean;
}

/**
 * Domain card: red = sync failed, or routes without an instance to serve them;
 * yellow = DynHost in error (the domain still answers on its previous IP);
 * gray = no routes; green otherwise.
 */
export function domainCardHealth(d: DomainForHealth): CardHealth {
  const routeCount = d._count?.routes ?? d.routes?.length ?? 0;
  const assigned = !!(d.traefik || d.traefikId);
  const reasons: HealthReason[] = [];

  if (d.syncStatus === 'SYNC_FAILED') reasons.push('sync_failed');
  if (routeCount > 0 && !assigned) reasons.push('unassigned');
  if (reasons.length > 0) return { level: 'red', reasons };

  if (d.dynHost?.enabled && d.dynHost.lastError) return { level: 'yellow', reasons: ['dynhost_error'] };
  if (routeCount === 0) return { level: 'gray', reasons: ['no_routes'] };
  return { level: 'green', reasons: [] };
}

/**
 * Instance card: red = ERROR (liveness saw the container down); yellow =
 * running with a config not yet applied; gray = PENDING / STOPPED, which are
 * intended states, not failures; green = RUNNING.
 */
export function instanceCardHealth(i: InstanceForHealth): CardHealth {
  if (i.status === 'ERROR') return { level: 'red', reasons: ['instance_error'] };
  if (i.status === 'PENDING') return { level: 'gray', reasons: ['not_deployed'] };
  if (i.status === 'STOPPED') return { level: 'gray', reasons: ['stopped'] };
  if (i.configDirty) return { level: 'yellow', reasons: ['config_dirty'] };
  return { level: 'green', reasons: [] };
}

export interface HealthClasses {
  /** Full border class set for DataView wrappers: neutral sides + colored 4px left stripe. */
  borderColor: string;
  statusDot: HealthLevel;
  /** Icon tint — only for warning/critical levels; undefined keeps the card's own default. */
  iconColor?: string;
  iconBg?: string;
}

const STRIPE: Record<HealthLevel, string> = {
  // `!` keeps the stripe through the wrapper's hover:border-* (all sides) override.
  red: 'border-l-4 !border-l-red-500 border-border',
  yellow: 'border-l-4 !border-l-yellow-500 border-border',
  green: 'border-l-4 !border-l-green-500 border-border',
  gray: 'border-l-4 !border-l-gray-500/60 border-border',
};

export function healthClasses(level: HealthLevel): HealthClasses {
  const base: HealthClasses = { borderColor: STRIPE[level], statusDot: level };
  if (level === 'red') return { ...base, iconColor: 'text-red-400', iconBg: 'bg-red-500/20' };
  if (level === 'yellow') return { ...base, iconColor: 'text-yellow-400', iconBg: 'bg-yellow-500/20' };
  return base;
}

/** Instance status badge colors, aligned with the card levels. */
export function instanceStatusBadgeClass(status: string): string {
  if (status === 'RUNNING') return 'bg-green-500/20 text-green-300';
  if (status === 'ERROR') return 'bg-red-500/20 text-red-300';
  return 'bg-gray-500/20 text-gray-300';
}
