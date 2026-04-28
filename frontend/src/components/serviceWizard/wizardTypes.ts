import type { Service, RouteType, WafMode, WafLevel, LoadBalancerStrategy } from '../../types';

/**
 * A backend slot in the wizard. Either `backendId` is set (referencing a
 * managed Backend) or `host` is set (Quick IP — the API will upsert a
 * Backend tagged auto-created on submit). Mutually exclusive.
 */
export interface WizardBackend {
  backendId: string | null;
  host: string;
  port: number;
  protocol: string;
  weight: number;
}

export interface WizardFormData {
  // Service
  name: string;
  description: string;
  loadBalancer: boolean;
  protocol: string;
  lbStrategy: LoadBalancerStrategy;
  backends: WizardBackend[];
  lbStickySessions: boolean;
  lbCookieName: string;
  lbHealthCheck: boolean;
  lbHealthPath: string;
  lbHealthInterval: string;
  lbHealthTimeout: string;
  lbPassHostHeader: boolean;
  insecureSkipVerify: boolean;
  // Service-level monitoring health check
  healthCheckMethod: string;
  healthCheckInterval: number;
  healthEndpoint: string;
  // Domain & Route
  domainId: string;
  subdomain: string;
  pathPrefix: string;
  routeType: RouteType;
  // Options
  tlsEnabled: boolean;
  wafEnabled: boolean;
  wafMode: WafMode;
  wafLevel: WafLevel;
  websocket: boolean;
  stripPrefix: boolean;
  passHostHeader: boolean;
  environment: string;
  tags: string;
}

export const DEFAULT_FORM_DATA: WizardFormData = {
  name: '',
  description: '',
  loadBalancer: false,
  protocol: 'http',
  lbStrategy: 'ROUND_ROBIN',
  backends: [{ backendId: null, host: '', port: 80, protocol: 'http', weight: 1 }],
  lbStickySessions: false,
  lbCookieName: '',
  lbHealthCheck: true,
  lbHealthPath: '/health',
  lbHealthInterval: '10s',
  lbHealthTimeout: '3s',
  lbPassHostHeader: true,
  insecureSkipVerify: false,
  healthCheckMethod: 'TCP',
  healthCheckInterval: 60,
  healthEndpoint: '',
  domainId: '',
  subdomain: '@',
  pathPrefix: '',
  routeType: 'HTTP',
  tlsEnabled: true,
  wafEnabled: false,
  wafMode: 'BLOCK',
  wafLevel: 'MEDIUM',
  websocket: false,
  stripPrefix: false,
  passHostHeader: true,
  environment: '',
  tags: '',
};

export function buildFormFromService(svc: Service): WizardFormData {
  const route = svc.routes?.[0];
  return {
    name: svc.name || '',
    description: svc.description || '',
    loadBalancer: svc.loadBalancer || false,
    protocol: svc.protocol || 'http',
    lbStrategy: svc.lbStrategy || 'ROUND_ROBIN',
    backends: svc.backends && svc.backends.length > 0
      ? svc.backends.map(j => ({
          backendId: j.backendId,
          host: '',
          port: j.port,
          protocol: j.protocol || 'http',
          weight: j.weight || 1
        }))
      : [{ backendId: null, host: '', port: 80, protocol: 'http', weight: 1 }],
    lbStickySessions: svc.lbStickySessions || false,
    lbCookieName: svc.lbCookieName || '',
    lbHealthCheck: svc.lbHealthCheck !== false,
    lbHealthPath: svc.lbHealthPath || '/health',
    lbHealthInterval: svc.lbHealthInterval || '10s',
    lbHealthTimeout: svc.lbHealthTimeout || '3s',
    lbPassHostHeader: svc.lbPassHostHeader !== false,
    insecureSkipVerify: (svc as { insecureSkipVerify?: boolean }).insecureSkipVerify === true,
    healthCheckMethod: svc.healthCheckMethod || 'TCP',
    healthCheckInterval: svc.healthCheckInterval || 60,
    healthEndpoint: svc.healthEndpoint || '',
    domainId: route?.domainId || '',
    subdomain: route?.subdomain || '@',
    pathPrefix: route?.pathPrefix || '',
    routeType: (route?.type as RouteType) || 'HTTP',
    tlsEnabled: route?.tlsEnabled !== false,
    wafEnabled: route?.wafEnabled || false,
    wafMode: route?.wafMode || 'BLOCK',
    wafLevel: route?.wafLevel || 'MEDIUM',
    websocket: route?.websocket || false,
    stripPrefix: route?.stripPrefix || false,
    passHostHeader: route?.passHostHeader !== false,
    environment: svc.environment || '',
    tags: svc.tags?.join(', ') || '',
  };
}
