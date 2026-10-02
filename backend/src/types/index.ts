// SPDX-License-Identifier: AGPL-3.0-or-later
export type {
  AuthenticatedRequest,
  SessionUser,
  ApiResponse,
  PaginatedResponse,
  ValidationError,
  BulkOperationResult,
} from './api.js';

export type {
  CreateInstanceDTO,
  UpdateInstanceDTO,
  WafExclusion,
  EntryPointDTO,
  TraefikStaticConfig,
  TraefikDynamicConfig,
  EntryPointConfig,
  CertResolverConfig,
  RouterConfig,
  ServiceConfig,
  TcpRouterConfig,
  TcpServiceConfig,
  UdpRouterConfig,
  UdpServiceConfig,
  TlsCertificate,
  DeployResult,
  DockerComposeConfig,
  DockerServiceConfig,
} from './traefik.js';

export type {
  CreateDomainDTO,
  UpdateDomainDTO,
  DnsRecordDTO,
  DynHostConfigDTO,
  DomainSyncResult,
  CertificateInfo,
  DomainWithRelations,
} from './domain.js';

export type {
  CreateServiceDTO,
  UpdateServiceDTO,
  ServiceBackendDTO,
  HealthCheckResult,
} from './service.js';

export type {
  CreateRouteDTO,
  UpdateRouteDTO,
} from './route.js';

export type {
  CreateChannelDTO,
  UpdateChannelDTO,
  SendNotificationPayload,
  NotificationResult,
} from './notification.js';

export type {
  LoginCredentials,
  JwtPayload,
  KeycloakTokenPayload,
  SessionData,
} from './auth.js';

export type {
  UpdateSettingsDTO,
  ContainerUpdateConfigDTO,
} from './settings.js';
