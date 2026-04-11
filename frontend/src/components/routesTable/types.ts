import type { Route, WafMode, WafLevel } from '../../types/models';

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
  wafEnabled: boolean;
  wafMode: WafMode;
  wafLevel: WafLevel;
  responseTimeout: number;
  idleTimeout: number;
}
