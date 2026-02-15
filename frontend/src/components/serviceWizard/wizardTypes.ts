import type { Service, RouteType, WafMode, WafLevel, LoadBalancerStrategy, DomainProvider } from '../../types';

export interface WizardBackend {
  url: string;
  weight: number;
}

export interface WizardFormData {
  // Step 1: Service
  name: string;
  description: string;
  loadBalancer: boolean;
  host: string;
  port: number | string;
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
  // Step 2: Domain & Route
  domainId: string;
  createNewDomain: boolean;
  newDomainName: string;
  newDomainProvider: DomainProvider;
  subdomain: string;
  pathPrefix: string;
  routeType: RouteType;
  // Step 3: Options
  tlsEnabled: boolean;
  wafEnabled: boolean;
  wafMode: WafMode;
  wafLevel: WafLevel;
  websocket: boolean;
  stripPrefix: boolean;
  environment: string;
  tags: string;
  healthEndpoint: string;
}

export const DEFAULT_FORM_DATA: WizardFormData = {
  name: '',
  description: '',
  loadBalancer: false,
  host: '',
  port: 80,
  protocol: 'http',
  lbStrategy: 'ROUND_ROBIN',
  backends: [{ url: '', weight: 1 }],
  lbStickySessions: false,
  lbCookieName: '',
  lbHealthCheck: true,
  lbHealthPath: '/health',
  lbHealthInterval: '10s',
  lbHealthTimeout: '3s',
  lbPassHostHeader: true,
  domainId: '',
  createNewDomain: false,
  newDomainName: '',
  newDomainProvider: 'MANUAL',
  subdomain: '@',
  pathPrefix: '',
  routeType: 'HTTP',
  tlsEnabled: true,
  wafEnabled: false,
  wafMode: 'BLOCK',
  wafLevel: 'MEDIUM',
  websocket: false,
  stripPrefix: false,
  environment: '',
  tags: '',
  healthEndpoint: '',
};

export function buildFormFromService(svc: Service): WizardFormData {
  const route = svc.routes?.[0];
  return {
    name: svc.name || '',
    description: svc.description || '',
    loadBalancer: svc.loadBalancer || false,
    host: svc.host || '',
    port: svc.port || 80,
    protocol: svc.protocol || 'http',
    lbStrategy: svc.lbStrategy || 'ROUND_ROBIN',
    backends: svc.backends && svc.backends.length > 0
      ? svc.backends.map(b => ({ url: b.url, weight: b.weight || 1 }))
      : [{ url: '', weight: 1 }],
    lbStickySessions: svc.lbStickySessions || false,
    lbCookieName: svc.lbCookieName || '',
    lbHealthCheck: svc.lbHealthCheck !== false,
    lbHealthPath: svc.lbHealthPath || '/health',
    lbHealthInterval: svc.lbHealthInterval || '10s',
    lbHealthTimeout: svc.lbHealthTimeout || '3s',
    lbPassHostHeader: svc.lbPassHostHeader !== false,
    domainId: route?.domainId || '',
    createNewDomain: false,
    newDomainName: '',
    newDomainProvider: 'MANUAL',
    subdomain: route?.subdomain || '@',
    pathPrefix: route?.pathPrefix || '',
    routeType: (route?.type as RouteType) || 'HTTP',
    tlsEnabled: route?.tlsEnabled !== false,
    wafEnabled: route?.wafEnabled || false,
    wafMode: route?.wafMode || 'BLOCK',
    wafLevel: route?.wafLevel || 'MEDIUM',
    websocket: route?.websocket || false,
    stripPrefix: route?.stripPrefix || false,
    environment: svc.environment || '',
    tags: svc.tags?.join(', ') || '',
    healthEndpoint: svc.healthEndpoint || '',
  };
}
