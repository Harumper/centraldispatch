// SPDX-License-Identifier: AGPL-3.0-or-later
import { ServiceType, ServiceStatus, HealthCheckMethod, LoadBalancerStrategy } from '@prisma/client';

export interface CreateServiceDTO {
  name: string;
  description?: string;
  host?: string;
  port?: number;
  type?: ServiceType;
  loadBalancer?: boolean;
  lbStrategy?: LoadBalancerStrategy;
  lbStickySessions?: boolean;
  lbCookieName?: string;
  lbHealthCheck?: boolean;
  lbHealthPath?: string;
  lbHealthInterval?: string;
  lbHealthTimeout?: string;
  lbPassHostHeader?: boolean;
  healthEndpoint?: string;
  healthCheckMethod?: HealthCheckMethod;
  healthCheckInterval?: number;
  tags?: string[];
  environment?: string;
}

export interface UpdateServiceDTO extends Partial<CreateServiceDTO> {
  status?: ServiceStatus;
  positionX?: number;
  positionY?: number;
}

export interface ServiceBackendDTO {
  url: string;
  weight?: number;
}

export interface HealthCheckResult {
  serviceId: string;
  status: ServiceStatus;
  backends: Array<{
    url: string;
    healthy: boolean;
    error?: string;
    responseTime?: number;
  }>;
  checkedAt: Date;
}
