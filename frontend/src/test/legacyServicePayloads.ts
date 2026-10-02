// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * VERBATIM copy of the CREATION mapping code as it existed before the shared
 * model (ServiceNew.tsx before lot 1b; source lines cited). It is the "before"
 * reference for the creation payload-equality tests. The edition references
 * were dropped in lot 1c, where the per-section divergences were reconciled
 * on purpose. Do not "fix" this file — a behaviour change is decided in the
 * model and reflected in the tests.
 */
import type { Backend, Domain, LoadBalancerStrategy, RouteType } from '../types/models';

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
