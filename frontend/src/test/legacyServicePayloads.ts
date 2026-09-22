/**
 * VERBATIM copies of the service-form mapping code as it existed before the
 * shared model (lot 1a/1b). Source lines are cited on each function. They are
 * the "before" reference for the payload-equality tests: the shared model and
 * the wired surfaces must produce exactly these payloads. Do not "fix" them —
 * a behaviour change is decided in the model and reflected here on purpose.
 */
import type { Backend, Domain, LoadBalancerStrategy, Route, RouteType, Service } from '../types/models';
import { primaryBackendUrl } from '../lib/backendDisplay';

// ------------------------------------------------------------ legacy shapes (wizardTypes.ts, deleted in 1b)
export interface LegacyWizardBackend { backendId: string | null; host: string; port: number; protocol: string; weight: number; ephemeral?: boolean }
export interface LegacyWizardFormData {
  name: string; description: string; loadBalancer: boolean; lbStrategy: LoadBalancerStrategy; backends: LegacyWizardBackend[];
  lbStickySessions: boolean; lbCookieName: string; lbHealthCheck: boolean; lbHealthPath: string; lbHealthInterval: string; lbHealthTimeout: string;
  lbPassHostHeader: boolean; insecureSkipVerify: boolean; healthCheckMethod: string; healthCheckInterval: number; healthEndpoint: string;
  domainId: string; subdomain: string; pathPrefix: string; routeType: RouteType;
  tlsEnabled: boolean; websocket: boolean; stripPrefix: boolean; passHostHeader: boolean; environment: string; tags: string;
}
export const LEGACY_DEFAULT_FORM_DATA: LegacyWizardFormData = { // wizardTypes.ts:50-77
  name: '', description: '', loadBalancer: false, lbStrategy: 'ROUND_ROBIN',
  backends: [{ backendId: null, host: '', port: 80, protocol: 'http', weight: 1 }],
  lbStickySessions: false, lbCookieName: '', lbHealthCheck: true, lbHealthPath: '/health', lbHealthInterval: '10s', lbHealthTimeout: '3s',
  lbPassHostHeader: true, insecureSkipVerify: false, healthCheckMethod: 'TCP', healthCheckInterval: 60, healthEndpoint: '',
  domainId: '', subdomain: '@', pathPrefix: '', routeType: 'HTTP',
  tlsEnabled: true, websocket: false, stripPrefix: false, passHostHeader: true, environment: '', tags: '',
};

// ------------------------------------------------------------ legacy: ServiceNew.tsx (before 1b)
export const legacyGetServiceUrl = (formData: LegacyWizardFormData, backendsList: Backend[] | undefined): string => { // :98-105
  const first = formData.backends.find(b => (b.backendId || b.host.trim()) && b.port > 0);
  if (!first) return '';
  const host = first.backendId ? (backendsList?.find(b => b.id === first.backendId)?.host || '<backend>') : first.host;
  return `${first.protocol}://${host}:${first.port}`;
};
export const legacyCreateService = (formData: LegacyWizardFormData): Record<string, unknown> => { // :137-156
  const svcData: Record<string, unknown> = {
    name: formData.name, description: formData.description,
    type: formData.routeType,
    healthEndpoint: formData.healthEndpoint, healthCheckMethod: formData.healthCheckMethod, healthCheckInterval: formData.healthCheckInterval,
    environment: formData.environment,
    tags: formData.tags ? formData.tags.split(/[\s,]+/).map(x => x.trim()).filter(Boolean) : [],
    loadBalancer: formData.loadBalancer, lbStrategy: formData.lbStrategy,
    lbStickySessions: formData.lbStickySessions, lbCookieName: formData.lbCookieName || null,
    lbHealthCheck: formData.lbHealthCheck, lbHealthPath: formData.lbHealthPath || null,
    lbHealthInterval: formData.lbHealthInterval, lbHealthTimeout: formData.lbHealthTimeout,
    lbPassHostHeader: formData.lbPassHostHeader, insecureSkipVerify: formData.insecureSkipVerify,
  };
  svcData.backends = formData.backends
    .filter(b => (b.backendId || b.host.trim()) && b.port > 0)
    .map(b => b.backendId
      ? { backendId: b.backendId, port: b.port, protocol: b.protocol, weight: b.weight }
      : { host: b.host.trim(), port: b.port, protocol: b.protocol, weight: b.weight, ephemeral: b.ephemeral === true });
  return svcData;
};
export const legacyCreateRoute = (formData: LegacyWizardFormData, domains: Domain[], serviceId: string, backendsList: Backend[]): Record<string, unknown> => ({ // :162-170
  name: `${formData.subdomain === '@' ? '' : formData.subdomain + '.'}${domains?.find(d => d.id === formData.domainId)?.name} -> ${formData.name}`,
  domainId: formData.domainId, serviceId, subdomain: formData.subdomain,
  pathPrefix: formData.routeType === 'HTTP' ? (formData.pathPrefix || null) : null,
  serviceUrl: legacyGetServiceUrl(formData, backendsList), serviceName: formData.name, type: formData.routeType,
  tlsEnabled: formData.tlsEnabled, certResolver: formData.tlsEnabled ? 'letsencrypt' : null,
  websocket: formData.websocket, stripPrefix: formData.stripPrefix, passHostHeader: formData.passHostHeader,
});

// ------------------------------------------------------------ legacy: GeneralSection.tsx
export type LegacyGeneralForm = ReturnType<typeof legacyGeneralFromService>;
export const legacyGeneralFromService = (s: Service) => ({ // :67-84
  name: s.name || '', description: s.description || '', type: s.type || 'HTTP', environment: s.environment || '',
  healthEndpoint: s.healthEndpoint || '', tags: s.tags?.join(', ') || '',
  healthCheckMethod: s.healthCheckMethod || 'TCP', healthCheckInterval: String(s.healthCheckInterval || 60),
  loadBalancer: s.loadBalancer ?? false, lbStrategy: s.lbStrategy || 'ROUND_ROBIN', lbStickySessions: s.lbStickySessions ?? false,
  lbCookieName: s.lbCookieName || '', lbHealthCheck: s.lbHealthCheck ?? false, lbHealthPath: s.lbHealthPath || '',
  lbHealthInterval: s.lbHealthInterval || '30s', lbHealthTimeout: s.lbHealthTimeout || '5s',
  lbPassHostHeader: s.lbPassHostHeader ?? true, insecureSkipVerify: s.insecureSkipVerify ?? false,
});
export const legacyGeneralSave = (form: LegacyGeneralForm): Record<string, unknown> => ({ // :100-116
  name: form.name, description: form.description, type: form.type,
  environment: form.environment, healthEndpoint: form.healthEndpoint,
  healthCheckMethod: form.healthCheckMethod, healthCheckInterval: parseInt(form.healthCheckInterval) || 60,
  tags: form.tags ? form.tags.split(/[\s,]+/).map(t => t.trim()).filter(Boolean) : [],
  loadBalancer: form.loadBalancer, lbStrategy: form.lbStrategy, lbStickySessions: form.lbStickySessions,
  lbCookieName: form.lbCookieName || null, lbHealthCheck: form.lbHealthCheck, lbHealthPath: form.lbHealthPath || null,
  lbHealthInterval: form.lbHealthInterval, lbHealthTimeout: form.lbHealthTimeout,
  lbPassHostHeader: form.lbPassHostHeader, insecureSkipVerify: form.insecureSkipVerify,
});

// ------------------------------------------------------------ legacy: pages/services/BackendsSection.tsx
export const legacyBackendsStart = (service: Service) => ({ // :59-70
  drafts: (service.backends || []).map(j => ({ backendId: j.backendId as string | null, host: '', port: j.port, protocol: j.protocol || 'http', weight: j.weight || 1 })),
  healthPath: service.lbHealthPath || '', healthInterval: service.lbHealthInterval || '10s', healthTimeout: service.lbHealthTimeout || '3s',
});
export const legacyBackendsSave = (st: ReturnType<typeof legacyBackendsStart>): Record<string, unknown> => ({ // :74-86
  backends: st.drafts.filter(d => (d.backendId || d.host.trim()) && d.port > 0).map(d => d.backendId
    ? { backendId: d.backendId, port: d.port, protocol: d.protocol, weight: d.weight }
    : { host: d.host.trim(), port: d.port, protocol: d.protocol, weight: d.weight, ephemeral: (d as { ephemeral?: boolean }).ephemeral === true }),
  lbHealthCheck: st.healthPath.trim() !== '', lbHealthPath: st.healthPath.trim() || null,
  lbHealthInterval: st.healthInterval || '10s', lbHealthTimeout: st.healthTimeout || '3s',
});

// ------------------------------------------------------------ legacy: ServiceRoutes.tsx
export const legacyDetailServiceUrl = (service: Service): string => { // :45-48
  if (service.loadBalancer && (!service.backends || service.backends.length === 0)) return '';
  return primaryBackendUrl(service);
};
export const legacyRouteEdit = (route: Route) => ({ // :96-101
  domainId: route.domainId, subdomain: route.subdomain || '@', pathPrefix: route.pathPrefix || '',
  type: route.type, enabled: route.enabled, tlsEnabled: route.tlsEnabled, websocket: route.websocket, stripPrefix: route.stripPrefix,
});
export const legacyRouteSave = (form: ReturnType<typeof legacyRouteEdit>, service: Service, editing: boolean, domainName: string): Record<string, unknown> => { // :106-117
  const data: Record<string, unknown> = { ...form, serviceUrl: legacyDetailServiceUrl(service), serviceName: service.name, serviceId: service.id };
  if (!editing) data.name = `${form.subdomain === '@' ? '' : form.subdomain + '.'}${domainName} -> ${service.name}`;
  return data;
};
