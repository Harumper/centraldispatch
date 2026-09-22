import type { RouteType, LoadBalancerStrategy } from '../../types';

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
  ephemeral?: boolean;
}

export interface WizardFormData {
  // Service
  name: string;
  description: string;
  loadBalancer: boolean;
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
  websocket: false,
  stripPrefix: false,
  passHostHeader: true,
  environment: '',
  tags: '',
};
