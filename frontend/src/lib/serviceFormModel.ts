// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Shared service form model — pure functions, consumed by the creation page
 * (lot 1b) and the detail-page edit sections (lot 1c).
 *
 * One value shape for the service form, plus the mappings both surfaces need:
 * raw Service/Route → values, values → API payloads, and the small derivations
 * (backend URL, route name, tags) that used to be copy-pasted per surface.
 *
 * Reconciled rules (lot 1c decisions):
 *  - the Traefik health check has ONE fallback set (path empty, 10s, 3s) and
 *    `lbHealthCheck` is DERIVED from a non-empty path — no checkbox anywhere;
 *  - the service `type` is derived from its first route (as at creation) and is
 *    read-only on edit;
 *  - the `loadBalancer` flag is display-only: toggling it never drops backends;
 *  - detail-page route payloads carry `stripPrefix` and `passHostHeader`.
 */
import type { LoadBalancerStrategy, Route, RouteType, Service, ServiceBackend } from '../types/models';
import { primaryBackendUrl } from './backendDisplay';

export type ServiceKind = 'HTTP' | 'TCP' | 'UDP';

/** One backend line: either a managed backend (`backendId`) or a free host (Quick IP). */
export interface BackendRow {
  backendId: string | null;
  host: string;
  port: number;
  protocol: string;
  weight: number;
  ephemeral?: boolean;
}

export interface ServiceValues {
  name: string;
  description: string;
  type: ServiceKind;
  environment: string;
  /** Comma/space separated in the form; parsed with `parseTags` for the API. */
  tags: string;
  loadBalancer: boolean;
  lbStrategy: LoadBalancerStrategy;
  backends: BackendRow[];
  lbStickySessions: boolean;
  lbCookieName: string;
  /** Traefik health check: empty path = disabled (see `healthCheckPayload`). */
  lbHealthPath: string;
  lbHealthInterval: string;
  lbHealthTimeout: string;
  lbPassHostHeader: boolean;
  insecureSkipVerify: boolean;
  healthCheckMethod: string;
  healthCheckInterval: number;
  healthEndpoint: string;
}

export interface RouteValues {
  domainId: string;
  subdomain: string;
  pathPrefix: string;
  type: RouteType;
  enabled: boolean;
  tlsEnabled: boolean;
  websocket: boolean;
  stripPrefix: boolean;
  passHostHeader: boolean;
  /** Branded error page for ALL errors (4xx too) — websites only (an API would get HTML). */
  brandAllErrors: boolean;
}

export interface ServiceFormValues {
  service: ServiceValues;
  route: RouteValues;
}

/**
 * Level-1 guard: an https backend row without insecureSkipVerify fails with x509
 * when the backend is self-signed or addressed by IP (the CentralDispatch
 * default). Warning only — a verifiable cert + hostname is legitimate.
 * h2c is cleartext HTTP/2, so it is not concerned.
 */
export const hasUnverifiedHttpsBackend = (service: Pick<ServiceValues, 'backends' | 'insecureSkipVerify'>): boolean =>
  !service.insecureSkipVerify && service.backends.some(b => b.protocol === 'https');

/** Track 1 lot 4: insecureSkipVerify only acts on https backend rows — the checkbox is offered for those. */
export const hasHttpsBackend = (service: Pick<ServiceValues, 'backends'>): boolean =>
  service.backends.some(b => b.protocol === 'https');

export const emptyBackendRow = (): BackendRow => ({ backendId: null, host: '', port: 80, protocol: 'http', weight: 1 });

/** Single Traefik health-check fallback set, aligned with the generator's own defaults (httpRouteHelpers). */
export const HEALTH_CHECK_FALLBACKS = { lbHealthPath: '', lbHealthInterval: '10s', lbHealthTimeout: '3s' } as const;

/** Creation defaults. */
export function defaultValues(): ServiceFormValues {
  return {
    service: {
      name: '', description: '', type: 'HTTP', environment: '', tags: '',
      loadBalancer: false, lbStrategy: 'ROUND_ROBIN', backends: [emptyBackendRow()],
      lbStickySessions: false, lbCookieName: '',
      lbHealthPath: '/health', lbHealthInterval: '10s', lbHealthTimeout: '3s',
      lbPassHostHeader: true, insecureSkipVerify: false,
      healthCheckMethod: 'TCP', healthCheckInterval: 60, healthEndpoint: '',
    },
    route: {
      domainId: '', subdomain: '@', pathPrefix: '', type: 'HTTP',
      enabled: true, tlsEnabled: true, websocket: false, stripPrefix: false, passHostHeader: true, brandAllErrors: false,
    },
  };
}

export type EditSection = 'general' | 'backends';

export function rowsFromJunctions(junctions: ServiceBackend[] | undefined): BackendRow[] {
  return (junctions || []).map(j => ({
    backendId: (j.backendId as string | null) ?? null,
    host: '',
    port: j.port,
    protocol: j.protocol || 'http',
    weight: j.weight || 1,
  }));
}

/** Service type as the UI shows it: the first route's type when there is one, else the stored value. */
export function deriveServiceType(svc: Pick<Service, 'type' | 'routes'>): ServiceKind {
  const fromRoute = svc.routes?.[0]?.type as ServiceKind | undefined;
  return fromRoute ?? (((svc.type as string) || 'HTTP') as ServiceKind);
}

/** Raw Service → editable service values (one fallback set for every section). */
export function fromService(svc: Service): ServiceValues {
  return {
    name: svc.name || '',
    description: svc.description || '',
    type: deriveServiceType(svc),
    environment: svc.environment || '',
    tags: formatTags(svc.tags),
    loadBalancer: svc.loadBalancer ?? false,
    lbStrategy: svc.lbStrategy || 'ROUND_ROBIN',
    backends: rowsFromJunctions(svc.backends),
    lbStickySessions: svc.lbStickySessions ?? false,
    lbCookieName: svc.lbCookieName || '',
    lbHealthPath: svc.lbHealthPath || HEALTH_CHECK_FALLBACKS.lbHealthPath,
    lbHealthInterval: svc.lbHealthInterval || HEALTH_CHECK_FALLBACKS.lbHealthInterval,
    lbHealthTimeout: svc.lbHealthTimeout || HEALTH_CHECK_FALLBACKS.lbHealthTimeout,
    lbPassHostHeader: svc.lbPassHostHeader ?? true,
    insecureSkipVerify: svc.insecureSkipVerify ?? false,
    healthCheckMethod: svc.healthCheckMethod || 'TCP',
    healthCheckInterval: svc.healthCheckInterval || 60,
    healthEndpoint: svc.healthEndpoint || '',
  };
}

/** Raw Route → editable route values (detail page). */
export function fromRoute(route: Route): RouteValues {
  return {
    domainId: route.domainId, subdomain: route.subdomain || '@', pathPrefix: route.pathPrefix || '',
    type: route.type, enabled: route.enabled, tlsEnabled: route.tlsEnabled,
    websocket: route.websocket, stripPrefix: route.stripPrefix,
    passHostHeader: route.passHostHeader ?? true,
    brandAllErrors: route.brandAllErrors ?? false,
  };
}

// ---------------------------------------------------------------- derivations

export function parseTags(raw: string): string[] {
  return raw ? raw.split(/[\s,]+/).map(x => x.trim()).filter(Boolean) : [];
}

export function formatTags(tags: string[] | undefined): string {
  return tags?.join(', ') || '';
}

export function isValidBackendRow(row: BackendRow): boolean {
  return !!(row.backendId || row.host.trim()) && row.port > 0;
}

/** Rows → API `backends[]` entries (ServiceBackendEntrySchema): by id, or by host for Quick IP. */
export function toBackendEntries(rows: BackendRow[]): Array<Record<string, unknown>> {
  return rows.filter(isValidBackendRow).map(b => b.backendId
    ? { backendId: b.backendId, port: b.port, protocol: b.protocol, weight: b.weight }
    : { host: b.host.trim(), port: b.port, protocol: b.protocol, weight: b.weight, ephemeral: b.ephemeral === true });
}

/** The ONE rule: a health check exists iff its path is non-empty. */
export function isHealthCheckEnabled(lbHealthPath: string): boolean {
  return lbHealthPath.trim() !== '';
}

/** `serviceUrl` for a NEW service: first valid row; managed hosts resolved via `backendHosts`. */
export function deriveServiceUrl(rows: BackendRow[], backendHosts: Record<string, string>): string {
  const first = rows.find(isValidBackendRow);
  if (!first) return '';
  const host = first.backendId ? (backendHosts[first.backendId] || '<backend>') : first.host;
  return `${first.protocol}://${host}:${first.port}`;
}

/** `serviceUrl` for an EXISTING service. */
export function deriveDetailServiceUrl(service: Service): string {
  if (service.loadBalancer && (!service.backends || service.backends.length === 0)) return '';
  return primaryBackendUrl(service);
}

export function deriveRouteName(subdomain: string, domainName: string, serviceName: string): string {
  return `${subdomain === '@' ? '' : subdomain + '.'}${domainName} -> ${serviceName}`;
}

// ---------------------------------------------------------------- payloads

/** POST /services body. `type` follows the route type; `lbHealthCheck` follows the path. */
export function toCreateServicePayload(v: ServiceFormValues): Record<string, unknown> {
  const s = v.service;
  return {
    name: s.name, description: s.description,
    type: v.route.type,
    healthEndpoint: s.healthEndpoint, healthCheckMethod: s.healthCheckMethod, healthCheckInterval: s.healthCheckInterval,
    environment: s.environment, tags: parseTags(s.tags),
    loadBalancer: s.loadBalancer, lbStrategy: s.lbStrategy,
    lbStickySessions: s.lbStickySessions, lbCookieName: s.lbCookieName || null,
    lbHealthCheck: isHealthCheckEnabled(s.lbHealthPath), lbHealthPath: s.lbHealthPath || null,
    lbHealthInterval: s.lbHealthInterval, lbHealthTimeout: s.lbHealthTimeout,
    // Track 1 lot 2-bis: the server refuses an explicit skip-verify without an https backend — never send a dead one.
    lbPassHostHeader: s.lbPassHostHeader, insecureSkipVerify: s.insecureSkipVerify && hasHttpsBackend(s),
    backends: toBackendEntries(s.backends),
  };
}

export interface CreateRouteContext { serviceId: string; domainName: string; backendHosts: Record<string, string> }

/** POST /routes body right after creation; null when no domain was picked. */
export function toCreateRoutePayload(v: ServiceFormValues, ctx: CreateRouteContext): Record<string, unknown> | null {
  const r = v.route;
  if (!r.domainId) return null;
  return {
    name: deriveRouteName(r.subdomain, ctx.domainName, v.service.name),
    domainId: r.domainId, serviceId: ctx.serviceId, subdomain: r.subdomain,
    pathPrefix: r.type === 'HTTP' ? (r.pathPrefix || null) : null,
    serviceUrl: deriveServiceUrl(v.service.backends, ctx.backendHosts), serviceName: v.service.name, type: r.type,
    tlsEnabled: r.tlsEnabled, certResolver: r.tlsEnabled ? 'letsencrypt' : null,
    websocket: r.websocket, stripPrefix: r.stripPrefix, passHostHeader: r.passHostHeader,
  };
}

/**
 * PUT /services/:id body per detail-page section.
 *  - general:  identity, monitoring, load-balancer settings, and the derived `type`
 *              (never the health check — it lives in the Backends tab);
 *  - backends: the junction rows and the Traefik health check (flag derived from the path).
 */
export function toUpdatePayload(section: EditSection, s: ServiceValues): Record<string, unknown> {
  if (section === 'backends') {
    const path = s.lbHealthPath.trim();
    return {
      backends: toBackendEntries(s.backends),
      lbHealthCheck: isHealthCheckEnabled(path),
      lbHealthPath: path || null,
      lbHealthInterval: s.lbHealthInterval || HEALTH_CHECK_FALLBACKS.lbHealthInterval,
      lbHealthTimeout: s.lbHealthTimeout || HEALTH_CHECK_FALLBACKS.lbHealthTimeout,
    };
  }
  return {
    name: s.name, description: s.description, type: s.type,
    environment: s.environment, healthEndpoint: s.healthEndpoint,
    healthCheckMethod: s.healthCheckMethod, healthCheckInterval: s.healthCheckInterval || 60,
    tags: parseTags(s.tags),
    loadBalancer: s.loadBalancer, lbStrategy: s.lbStrategy, lbStickySessions: s.lbStickySessions,
    lbCookieName: s.lbCookieName || null,
    // Track 1 lot 2-bis: the server refuses an explicit skip-verify without an https backend — never send a dead one.
    lbPassHostHeader: s.lbPassHostHeader, insecureSkipVerify: s.insecureSkipVerify && hasHttpsBackend(s),
  };
}

export interface DetailRouteContext { service: Service; domainName?: string }

/** POST/PUT /routes body from the detail page (route options included, as at creation). */
export function toDetailRoutePayload(r: RouteValues, ctx: DetailRouteContext, mode: 'create' | 'update'): Record<string, unknown> {
  const data: Record<string, unknown> = {
    domainId: r.domainId, subdomain: r.subdomain, pathPrefix: r.pathPrefix, type: r.type,
    enabled: r.enabled, tlsEnabled: r.tlsEnabled, websocket: r.websocket,
    stripPrefix: r.stripPrefix, passHostHeader: r.passHostHeader, brandAllErrors: r.brandAllErrors,
    serviceUrl: deriveDetailServiceUrl(ctx.service), serviceName: ctx.service.name, serviceId: ctx.service.id,
  };
  if (mode === 'create') data.name = deriveRouteName(r.subdomain, ctx.domainName || '', ctx.service.name);
  return data;
}
