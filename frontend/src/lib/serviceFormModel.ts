/**
 * Shared service form model — lot 1a: PURE and NOT WIRED to any surface yet.
 *
 * One value shape for the service form (creation wizard and detail-page
 * edition), plus the mappings both surfaces need: raw Service → values,
 * values → API payloads, and the small derivations (backend URL, route name,
 * tags) that are currently copy-pasted per surface.
 *
 * Fidelity rule for this lot: every payload builder reproduces EXACTLY what the
 * corresponding surface sends today (see the payload-equality tests). Where the
 * surfaces disagree (defaults, fields sent), the disagreement is exposed as an
 * explicit option or constant and flagged `DIVERGENCE` — it is reconciled in
 * lot 1c, not silently here.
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
  lbHealthCheck: boolean;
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
}

export interface ServiceFormValues {
  service: ServiceValues;
  route: RouteValues;
}

export const emptyBackendRow = (): BackendRow => ({ backendId: null, host: '', port: 80, protocol: 'http', weight: 1 });

/** Creation defaults — identical to today's wizard DEFAULT_FORM_DATA (wizardTypes.ts). */
export function defaultValues(): ServiceFormValues {
  return {
    service: {
      name: '', description: '', type: 'HTTP', environment: '', tags: '',
      loadBalancer: false, lbStrategy: 'ROUND_ROBIN', backends: [emptyBackendRow()],
      lbStickySessions: false, lbCookieName: '',
      lbHealthCheck: true, lbHealthPath: '/health', lbHealthInterval: '10s', lbHealthTimeout: '3s',
      lbPassHostHeader: true, insecureSkipVerify: false,
      healthCheckMethod: 'TCP', healthCheckInterval: 60, healthEndpoint: '',
    },
    route: {
      domainId: '', subdomain: '@', pathPrefix: '', type: 'HTTP',
      enabled: true, tlsEnabled: true, websocket: false, stripPrefix: false, passHostHeader: true,
    },
  };
}

export type EditSection = 'general' | 'backends';

/**
 * DIVERGENCE (to reconcile in lot 1c): the two detail-page sections fall back
 * to different Traefik health-check defaults when the service has none stored.
 *  - General  (GeneralSection.tsx:78-81):  lbHealthCheck false, '', 30s, 5s
 *  - Backends (BackendsSection.tsx:68-70): '', 10s, 3s  (lbHealthCheck is re-derived from the path on save)
 * The creation wizard uses true, '/health', 10s, 3s (see defaultValues).
 */
export const EDIT_FALLBACKS: Record<EditSection, Pick<ServiceValues, 'lbHealthCheck' | 'lbHealthPath' | 'lbHealthInterval' | 'lbHealthTimeout'>> = {
  general: { lbHealthCheck: false, lbHealthPath: '', lbHealthInterval: '30s', lbHealthTimeout: '5s' },
  backends: { lbHealthCheck: false, lbHealthPath: '', lbHealthInterval: '10s', lbHealthTimeout: '3s' },
};

export function rowsFromJunctions(junctions: ServiceBackend[] | undefined): BackendRow[] {
  return (junctions || []).map(j => ({
    backendId: (j.backendId as string | null) ?? null,
    host: '',
    port: j.port,
    protocol: j.protocol || 'http',
    weight: j.weight || 1,
  }));
}

/** Raw Service → editable service values, with the fallbacks of the section that will edit them. */
export function fromService(svc: Service, section: EditSection = 'general'): ServiceValues {
  const fb = EDIT_FALLBACKS[section];
  return {
    name: svc.name || '',
    description: svc.description || '',
    type: ((svc.type as string) || 'HTTP') as ServiceKind,
    environment: svc.environment || '',
    tags: formatTags(svc.tags),
    loadBalancer: svc.loadBalancer ?? false,
    lbStrategy: svc.lbStrategy || 'ROUND_ROBIN',
    backends: rowsFromJunctions(svc.backends),
    lbStickySessions: svc.lbStickySessions ?? false,
    lbCookieName: svc.lbCookieName || '',
    lbHealthCheck: svc.lbHealthCheck ?? fb.lbHealthCheck,
    lbHealthPath: svc.lbHealthPath || fb.lbHealthPath,
    lbHealthInterval: svc.lbHealthInterval || fb.lbHealthInterval,
    lbHealthTimeout: svc.lbHealthTimeout || fb.lbHealthTimeout,
    lbPassHostHeader: svc.lbPassHostHeader ?? true,
    insecureSkipVerify: svc.insecureSkipVerify ?? false,
    healthCheckMethod: svc.healthCheckMethod || 'TCP',
    healthCheckInterval: svc.healthCheckInterval || 60,
    healthEndpoint: svc.healthEndpoint || '',
  };
}

/** Raw Route → editable route values (detail page, ServiceRoutes.tsx:96-101). */
export function fromRoute(route: Route): RouteValues {
  return {
    domainId: route.domainId, subdomain: route.subdomain || '@', pathPrefix: route.pathPrefix || '',
    type: route.type, enabled: route.enabled, tlsEnabled: route.tlsEnabled,
    websocket: route.websocket, stripPrefix: route.stripPrefix,
    passHostHeader: route.passHostHeader ?? true,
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

/** Legacy `serviceUrl` for a NEW service: first valid row; managed hosts resolved via `backendHosts`. */
export function deriveServiceUrl(rows: BackendRow[], backendHosts: Record<string, string>): string {
  const first = rows.find(isValidBackendRow);
  if (!first) return '';
  const host = first.backendId ? (backendHosts[first.backendId] || '<backend>') : first.host;
  return `${first.protocol}://${host}:${first.port}`;
}

/** Legacy `serviceUrl` for an EXISTING service (ServiceRoutes.tsx:45-48). */
export function deriveDetailServiceUrl(service: Service): string {
  if (service.loadBalancer && (!service.backends || service.backends.length === 0)) return '';
  return primaryBackendUrl(service);
}

export function deriveRouteName(subdomain: string, domainName: string, serviceName: string): string {
  return `${subdomain === '@' ? '' : subdomain + '.'}${domainName} -> ${serviceName}`;
}

// ---------------------------------------------------------------- payloads

/** POST /services body, as the wizard sends it (ServiceNew.tsx:137-156). `type` follows the route type. */
export function toCreateServicePayload(v: ServiceFormValues): Record<string, unknown> {
  const s = v.service;
  return {
    name: s.name, description: s.description,
    type: v.route.type,
    healthEndpoint: s.healthEndpoint, healthCheckMethod: s.healthCheckMethod, healthCheckInterval: s.healthCheckInterval,
    environment: s.environment, tags: parseTags(s.tags),
    loadBalancer: s.loadBalancer, lbStrategy: s.lbStrategy,
    lbStickySessions: s.lbStickySessions, lbCookieName: s.lbCookieName || null,
    lbHealthCheck: s.lbHealthCheck, lbHealthPath: s.lbHealthPath || null,
    lbHealthInterval: s.lbHealthInterval, lbHealthTimeout: s.lbHealthTimeout,
    lbPassHostHeader: s.lbPassHostHeader, insecureSkipVerify: s.insecureSkipVerify,
    backends: toBackendEntries(s.backends),
  };
}

export interface CreateRouteContext { serviceId: string; domainName: string; backendHosts: Record<string, string> }

/** POST /routes body right after creation (ServiceNew.tsx:162-170); null when no domain was picked. */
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

/** PUT /services/:id body per detail-page section (GeneralSection.tsx:100-116, BackendsSection.tsx:74-86). */
export function toUpdatePayload(section: EditSection, s: ServiceValues): Record<string, unknown> {
  if (section === 'backends') {
    // DIVERGENCE: this section re-derives lbHealthCheck from the path and ignores the checkbox.
    return {
      backends: toBackendEntries(s.backends),
      lbHealthCheck: s.lbHealthPath.trim() !== '',
      lbHealthPath: s.lbHealthPath.trim() || null,
      lbHealthInterval: s.lbHealthInterval || '10s',
      lbHealthTimeout: s.lbHealthTimeout || '3s',
    };
  }
  return {
    name: s.name, description: s.description, type: s.type,
    environment: s.environment, healthEndpoint: s.healthEndpoint,
    healthCheckMethod: s.healthCheckMethod, healthCheckInterval: s.healthCheckInterval || 60,
    tags: parseTags(s.tags),
    loadBalancer: s.loadBalancer, lbStrategy: s.lbStrategy, lbStickySessions: s.lbStickySessions,
    lbCookieName: s.lbCookieName || null, lbHealthCheck: s.lbHealthCheck, lbHealthPath: s.lbHealthPath || null,
    lbHealthInterval: s.lbHealthInterval, lbHealthTimeout: s.lbHealthTimeout,
    lbPassHostHeader: s.lbPassHostHeader, insecureSkipVerify: s.insecureSkipVerify,
  };
}

export interface DetailRouteContext { service: Service; domainName?: string }

/**
 * POST/PUT /routes body from the detail page (ServiceRoutes.tsx:106-117).
 * DIVERGENCE: unlike the wizard, this surface never sends `passHostHeader` nor `certResolver`,
 * and sends `pathPrefix` as-is (never null). Kept identical here.
 */
export function toDetailRoutePayload(r: RouteValues, ctx: DetailRouteContext, mode: 'create' | 'update'): Record<string, unknown> {
  const data: Record<string, unknown> = {
    domainId: r.domainId, subdomain: r.subdomain, pathPrefix: r.pathPrefix, type: r.type,
    enabled: r.enabled, tlsEnabled: r.tlsEnabled, websocket: r.websocket, stripPrefix: r.stripPrefix,
    serviceUrl: deriveDetailServiceUrl(ctx.service), serviceName: ctx.service.name, serviceId: ctx.service.id,
  };
  if (mode === 'create') data.name = deriveRouteName(r.subdomain, ctx.domainName || '', ctx.service.name);
  return data;
}
