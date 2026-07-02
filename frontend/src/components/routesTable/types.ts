import type { Route } from '../../types/models';

export interface FlatRoute extends Route {
  domainName: string;
  domainProvider: string;
  fullDomain: string;
}

export interface EditFormState {
  subdomain: string;
  pathPrefix: string;
  type: string;
  enabled: boolean;
  tlsEnabled: boolean;
  websocket: boolean;
  stripPrefix: boolean;
  passHostHeader: boolean;
  responseTimeout: number;
  idleTimeout: number;
}
