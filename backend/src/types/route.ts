// SPDX-License-Identifier: AGPL-3.0-or-later
import { RouteType } from '@prisma/client';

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
  responseTimeout?: number;
  idleTimeout?: number;
}

export interface UpdateRouteDTO extends Partial<CreateRouteDTO> {}
