// SPDX-License-Identifier: AGPL-3.0-or-later
import { TraefikRole, TraefikStatus, WafMode, WafLevel, TransportProtocol, RoutingMode } from '@prisma/client';

export interface CreateInstanceDTO {
  name: string;
  description?: string;
  role: TraefikRole;
  containerName: string;
  httpPort?: number;
  httpsPort?: number;
  dashboardPort?: number;
  parentId?: string;
  dockerEnabled?: boolean;
  dockerNetwork?: string;
  dockerExposedByDefault?: boolean;
}

export interface UpdateInstanceDTO extends Partial<CreateInstanceDTO> {
  status?: TraefikStatus;
  configDirty?: boolean;
  positionX?: number;
  positionY?: number;
  wafEnabled?: boolean;
  wafMode?: WafMode;
  wafLevel?: WafLevel;
  wafPort?: number;
  wafExclusions?: WafExclusion[];
}

export interface WafExclusion {
  path: string;
  ruleIds: string[];
  description?: string;
  /** Optional ModSecurity target (e.g. "ARGS:code") for a surgical exclusion. */
  target?: string;
}

export interface EntryPointDTO {
  name: string;
  port: number;
  transport?: TransportProtocol;
  routingMode?: RoutingMode;
  tlsEnabled?: boolean;
  certResolver?: string;
  proxyProtocol?: boolean;
  forwardedHeaders?: boolean;
  description?: string;
}

export interface TraefikStaticConfig {
  entryPoints: Record<string, EntryPointConfig>;
  api?: { dashboard: boolean; insecure?: boolean };
  providers?: Record<string, unknown>;
  certificatesResolvers?: Record<string, CertResolverConfig>;
  log?: { level: string };
}

export interface EntryPointConfig {
  address: string;
  http?: {
    redirections?: {
      entryPoint?: { to: string; scheme: string; permanent: boolean };
    };
  };
  transport?: { respondingTimeouts?: Record<string, string> };
  proxyProtocol?: { trustedIPs: string[] };
  forwardedHeaders?: { trustedIPs: string[] };
}

export interface CertResolverConfig {
  acme: {
    email: string;
    storage: string;
    httpChallenge?: { entryPoint: string };
    dnsChallenge?: { provider: string; delayBeforeCheck: number; resolvers: string[] };
  };
}

export interface TraefikDynamicConfig {
  http?: {
    routers?: Record<string, RouterConfig>;
    services?: Record<string, ServiceConfig>;
    middlewares?: Record<string, unknown>;
  };
  tcp?: {
    routers?: Record<string, TcpRouterConfig>;
    services?: Record<string, TcpServiceConfig>;
  };
  udp?: {
    routers?: Record<string, UdpRouterConfig>;
    services?: Record<string, UdpServiceConfig>;
  };
  tls?: {
    certificates?: TlsCertificate[];
  };
}

export interface RouterConfig {
  rule: string;
  service: string;
  entryPoints: string[];
  tls?: { certResolver?: string } | boolean;
  middlewares?: string[];
  priority?: number;
}

export interface ServiceConfig {
  loadBalancer: {
    servers: Array<{ url: string }>;
    passHostHeader?: boolean;
    sticky?: { cookie: { name: string } };
    healthCheck?: {
      path: string;
      interval: string;
      timeout: string;
    };
  };
}

export interface TcpRouterConfig {
  rule: string;
  service: string;
  entryPoints: string[];
  tls?: { passthrough: boolean };
}

export interface TcpServiceConfig {
  loadBalancer: {
    servers: Array<{ address: string }>;
  };
}

export interface UdpRouterConfig {
  entryPoints: string[];
  service: string;
}

export interface UdpServiceConfig {
  loadBalancer: {
    servers: Array<{ address: string }>;
  };
}

export interface TlsCertificate {
  certFile: string;
  keyFile: string;
}

export interface DeployResult {
  success: boolean;
  containerId?: string;
  containerName?: string;
  error?: string;
}

export interface DockerComposeConfig {
  version: string;
  services: Record<string, DockerServiceConfig>;
  networks?: Record<string, unknown>;
}

export interface DockerServiceConfig {
  image: string;
  container_name: string;
  restart: string;
  ports: string[];
  volumes: string[];
  networks: string[];
  labels?: Record<string, string>;
  command?: string[];
}
