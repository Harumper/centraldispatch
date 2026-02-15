import { RouteType, WafMode, WafLevel } from '@prisma/client';

export interface CreateRouteDTO {
  name: string;
  domainId: string;
  serviceId?: string;
  type?: RouteType;
  subdomain?: string;
  pathPrefix?: string;
  serviceUrl: string;
  serviceName?: string;
  middlewares?: unknown[];
  tlsEnabled?: boolean;
  certResolver?: string;
  priority?: number;
  enabled?: boolean;
  stripPrefix?: boolean;
  passHostHeader?: boolean;
  websocket?: boolean;
  customHeaders?: Record<string, string>;
  basicAuth?: string;
  ipWhitelist?: string[];
  wafEnabled?: boolean;
  wafMode?: WafMode;
  wafLevel?: WafLevel;
  wafCustomRules?: string[];
  responseTimeout?: number;
  idleTimeout?: number;
}

export interface UpdateRouteDTO extends Partial<CreateRouteDTO> {}
