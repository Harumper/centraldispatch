// SPDX-License-Identifier: AGPL-3.0-or-later
// Enums (mirrored from Prisma for frontend use)

export type TraefikRole = 'MASTER' | 'DISPATCHER';
export type TraefikStatus = 'RUNNING' | 'STOPPED' | 'ERROR' | 'PENDING';
export type TransportProtocol = 'TCP' | 'UDP';
export type RoutingMode = 'HTTP' | 'HTTPS' | 'TCP_PASSTHROUGH' | 'UDP_PASSTHROUGH';
export type DomainSyncStatus = 'OK' | 'SYNC_FAILED';
export type WwwRedirect = 'NONE' | 'APEX_TO_WWW' | 'WWW_TO_APEX';
export type CertificateType = 'LETSENCRYPT' | 'NONE';
/** Lot A1: how a domain obtains its certificates (UI choice lands in A4). */
export type CertMode = 'DNS_WILDCARD' | 'HTTP_PER_HOST';
/** Lot 5: where a domain's public TLS ends, and who holds the key when it is the Dispatcher. */
export type TlsTermination = 'MASTER' | 'DISPATCHER';
export type CertCustody = 'ISOLATED' | 'CENTRAL';
export type DnsRecordType = 'A' | 'AAAA' | 'CNAME' | 'TXT' | 'MX' | 'SRV' | 'NS' | 'PTR' | 'CAA';
export type DnsRecordStatus = 'SYNCED' | 'PENDING' | 'ERROR' | 'LOCAL_ONLY';
export type DynHostProvider = 'OVH' | 'OVH_API' | 'NOIP' | 'DYNDNS' | 'CLOUDFLARE';
export type ServiceType = 'HTTP' | 'HTTPS' | 'TCP' | 'UDP';
export type ServiceStatus = 'ONLINE' | 'OFFLINE' | 'UNKNOWN' | 'MAINTENANCE';
export type HealthCheckMethod = 'TCP' | 'HEAD' | 'GET' | 'ICMP' | 'NONE';
// Single front-side source of truth for LB strategies. The front can't import
// Prisma's $Enums (server-only package), so this const mirrors the Prisma enum
// LoadBalancerStrategy in ONE place; the type DERIVES from the const, so every
// consumer (select options, labels, comparisons) is compiler-checked and a
// stale value (e.g. 'WRR') fails to compile. Keep in sync with the Prisma enum.
export const LOAD_BALANCER_STRATEGIES = ['ROUND_ROBIN', 'WEIGHTED', 'FAILOVER'] as const;
export type LoadBalancerStrategy = typeof LOAD_BALANCER_STRATEGIES[number];
export const LOAD_BALANCER_STRATEGY_LABELS: Record<LoadBalancerStrategy, string> = {
  ROUND_ROBIN: 'Round-Robin',
  WEIGHTED: 'Weighted',
  FAILOVER: 'Failover',
};
export type RouteType = 'HTTP' | 'TCP' | 'UDP';
export type WafMode = 'BLOCK' | 'DETECT';
export type WafLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'PARANOID';
export type UserRole = 'ADMIN' | 'OPERATOR' | 'VIEWER' | 'CLIENT';
export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'PENDING';
export type NotificationChannelType = 'EMAIL' | 'DISCORD' | 'SIGNAL';
export type NotificationEvent =
  | 'CONTAINER_UPDATE_AVAILABLE' | 'CONTAINER_UPDATED' | 'CONTAINER_UPDATE_FAILED'
  | 'CONTAINER_STOPPED' | 'CONTAINER_STARTED'
  | 'CERTIFICATE_EXPIRING' | 'CERTIFICATE_RENEWED' | 'CERTIFICATE_RENEWAL_FAILED'
  | 'BACKUP_COMPLETED' | 'BACKUP_FAILED'
  | 'SERVICE_UNHEALTHY' | 'SERVICE_RECOVERED'
  | 'SYSTEM_ERROR'
  | 'LOCAL_DNS_BLOCKER_MISSING' | 'LOCAL_DNS_LEAK' | 'LOCAL_DNS_DOWN'
  | 'CERTIFICATE_DEFAULT_SERVED';
/** Canvas Lot 4: outcome of the scheduled TLS certificate sweep. */
export type CertCheckStatus = 'OK' | 'EXPIRING' | 'DEFAULT_CERT' | 'STAGING' | 'ERROR' | 'UNREACHABLE';
/** Split-DNS S4: outcome of the scheduled local-resolution check. */
export type LocalCheckStatus = 'OK' | 'TXT_MISSING' | 'CASCADE_LEAK' | 'DNS_DOWN' | 'ERROR';
export type AcmeChallengeType = 'HTTP' | 'DNS';
/** DNS credential providers (multi-provider L1). Only OVH is injected into the ACME emitter until L2. */
export type DnsProviderType = 'OVH' | 'CLOUDFLARE';
export type ErrorSeverity = 'WARNING' | 'ERROR' | 'CRITICAL';

// Models

/** GET /traefik/instances/:id/version — what actually runs, read from the container. */
/** B4: the running container's static config (traefik.yml, injected ACME credential) vs the generated one. */
export interface StaticDrift {
  /** null = cannot tell (legacy container without labels and no readable mtime). */
  recreateRequired: boolean | null;
  reasons: Array<'static-config' | 'credential-env' | 'broker-identity'>;
  detectedBy: 'labels' | 'mtime' | null;
}

export interface InstanceVersionInfo {
  version: string | null;
  image?: string;
  imageId?: string;
  created?: string;
  status?: string;
  networks?: string[];
  staticConfig?: StaticDrift;
  error?: string;
}

export interface TraefikInstance {
  id: string;
  /** Delegation: a client's parent Master comes as { id, role, silhouette: true } — structure, no data. */
  silhouette?: boolean;
  name: string;
  description?: string | null;
  role: TraefikRole;
  status: TraefikStatus;
  autoUpdate: boolean;
  containerName: string;
  httpPort: number;
  httpsPort: number;
  dashboardPort?: number | null;
  metricsPort?: number | null;
  positionX: number;
  positionY: number;
  configDirty: boolean;
  lastConfigAppliedAt?: string | null;
  dockerEnabled: boolean;
  dockerNetwork?: string | null;
  dockerExposedByDefault: boolean;
  wafEnabled: boolean;
  /** WAF lot A — suspended by an admin: every domain DetectionOnly (observes, never blocks), whatever its mode. */
  wafSuspended?: boolean;
  wafContainerName?: string | null;
  wafMode: WafMode;
  wafLevel: WafLevel;
  wafPort: number;
  wafExclusions: WafExclusion[];
  customConfig?: string | null;
  parentId?: string | null;
  parent?: TraefikInstance | null;
  children?: TraefikInstance[];
  domains?: Domain[];
  entryPoints?: EntryPoint[];
  createdAt: string;
  updatedAt: string;
}

export interface WafExclusion {
  path: string;
  ruleIds: string[];
  description?: string;
  /** Optional ModSecurity target (e.g. "ARGS:code") — surgical, per-parameter. */
  target?: string;
}

export interface EntryPoint {
  id: string;
  traefikId: string;
  name: string;
  port: number;
  transport: TransportProtocol;
  routingMode: RoutingMode;
  tlsEnabled: boolean;
  certResolver?: string | null;
  proxyProtocol: boolean;
  forwardedHeaders: boolean;
  readTimeoutSec: number;
  writeTimeoutSec: number;
  idleTimeoutSec: number;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Domain {
  id: string;
  name: string;
  /** Split-DNS S2: a Technitium zone of this exact name exists (resolved internally). Computed by the API. */
  localZone?: boolean;
  /** Split-DNS S4: last scheduled check (null = not monitored). */
  localCheckStatus?: LocalCheckStatus | null;
  localCheckedAt?: string | null;
  /** Canvas Lot 4: what is really served on :443 (scheduled sweep). */
  certCheckStatus?: CertCheckStatus | null;
  certCheckedAt?: string | null;
  certHost?: string | null;
  certIssuer?: string | null;
  certNotAfter?: string | null;
  certError?: string | null;
  description?: string | null;
  syncStatus: DomainSyncStatus;
  traefikId?: string | null;
  traefik?: TraefikInstance | null;
  positionX: number;
  positionY: number;
  autoSync: boolean;
  lastSyncAt?: string | null;
  syncError?: string | null;
  forceHttps: boolean;
  /** Split-DNS S3: opt out of the automatic lan-only ipAllowList on a localZone domain. */
  disableLanOnly?: boolean;
  wwwRedirect: WwwRedirect;
  certificateType: CertificateType;
  certMode?: CertMode;
  tlsTermination?: TlsTermination;
  /** Lot C2: where TLS ACTUALLY ends now (`tlsTermination` is the wish) — a handover while they differ. */
  tlsTerminationActive?: TlsTermination;
  dispatcherCustody?: CertCustody;
  /** Track 2 brique 4 — the WAF of this domain (applied by its Dispatcher's WAF container, by Host). */
  wafEnabled?: boolean;
  wafMode?: WafMode;
  wafLevel?: WafLevel;
  wildcardSans: string[];
  dynHost?: DynHostConfig | null;
  records?: DnsRecord[];
  routes?: Route[];
  /** GET /domains: counts of DNS records and routes (0 routes = inert domain). */
  _count?: { records?: number; routes?: number };
  /** DynHost (OVH_API) credential — L3 name (was ovhCredentialId). */
  dnsCredentialId?: string | null;
  /** L3 direct issuance: this domain issues its own certificates with this credential; null = hub delegation. */
  acmeCredentialId?: string | null;
  acmeCredential?: { id: string; name: string; provider: DnsProviderType } | null;
  createdAt: string;
  updatedAt: string;
}

export interface DnsRecord {
  id: string;
  domainId: string;
  subdomain: string;
  type: DnsRecordType;
  value: string;
  ttl: number;
  priority?: number | null;
  ovhRecordId?: string | null;
  status: DnsRecordStatus;
  traefikEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DynHostConfig {
  id: string;
  domainId: string;
  provider: DynHostProvider;
  hostname: string;
  username: string;
  password: string;
  enabled: boolean;
  lastIp?: string | null;
  lastUpdate?: string | null;
  lastError?: string | null;
  checkInterval: number;
  createdAt: string;
  updatedAt: string;
}

export interface Service {
  id: string;
  name: string;
  description?: string | null;
  host?: string | null;
  port?: number | null;
  type: ServiceType;
  loadBalancer: boolean;
  lbStrategy: LoadBalancerStrategy;
  lbStickySessions: boolean;
  lbCookieName?: string | null;
  lbHealthCheck: boolean;
  lbHealthPath?: string | null;
  lbHealthInterval: string;
  lbHealthTimeout: string;
  lbPassHostHeader: boolean;
  insecureSkipVerify?: boolean;
  backends?: ServiceBackend[];
  status: ServiceStatus;
  lastCheckedAt?: string | null;
  healthEndpoint?: string | null;
  healthCheckMethod: HealthCheckMethod;
  healthCheckInterval: number;
  positionX: number;
  positionY: number;
  tags: string[];
  environment?: string | null;
  routes?: Route[];
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Backend {
  id: string;
  name: string;
  host: string;
  description?: string | null;
  tags: string[];
  ephemeral?: boolean;
  reachable: boolean;
  lastCheckedAt?: string | null;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { services?: number };
  services?: ServiceBackend[];
  /** VPN module: set for a REMOTE backend (its internal machine; null/absent = local network). */
  meshNodeId?: string | null;
  meshNode?: { id: string; name: string; status: 'PENDING' | 'ACTIVE' | 'REVOKED' } | null;
  /** Lot T5 (Pro, agents on): the cert agent running there — its id only (absent otherwise). */
  certAgent?: { id: string } | null;
  /** P1 v2: a scoped operator's access on it (mode, port range) — absent for anyone unrestricted. */
  access?: import('../lib/backendAccess').BackendAccess;
}

export interface ServiceBackend {
  id: string;
  serviceId: string;
  backendId: string;
  backend?: Backend;
  port: number;
  protocol: string;
  weight: number;
  healthy: boolean;
  lastHealthCheck?: string | null;
  healthError?: string | null;
  service?: { id: string; name: string; type?: string };
  /** Track 2 brique 2 — last TLS probe by CD (facts; null = never probed). */
  tlsProbedAt?: string | null;
  tlsProbeAttemptAt?: string | null;
  tlsSpeaks?: boolean | null;
  tlsChainValid?: boolean | null;
  tlsAnswersClear?: boolean | null;
  tlsProbeName?: string | null;
  tlsIssuer?: string | null;
  tlsNotAfter?: string | null;
  tlsVerifyError?: string | null;
  tlsProbeError?: string | null;
  tlsSans?: string[];
  /** Track 2 brique 3 — real strict bridging: the name verified (decoupled from the host) and the trust anchor. */
  verifyServerName?: string | null;
  verifyAnchorId?: string | null;
  verifyAnchor?: { id: string; name: string; kind: 'CA' | 'PIN' } | null;
  /** Brique 3 Part B (Pro): the verification was set by the backend's cert agent (its certificate's name). */
  verifyByAgent?: boolean;
}

export interface TrustAnchor { id: string; name: string; kind: 'CA' | 'PIN'; fingerprint: string; subject?: string | null; notAfter?: string | null; _count?: { junctions: number } }

export interface Route {
  id: string;
  name: string;
  domainId: string;
  domain?: Domain;
  serviceId?: string | null;
  service?: Service | null;
  type: RouteType;
  subdomain: string;
  pathPrefix?: string | null;
  serviceUrl: string;
  serviceName?: string | null;
  middlewares: unknown[];
  tlsEnabled: boolean;
  certResolver: string;
  priority: number;
  enabled: boolean;
  stripPrefix: boolean;
  passHostHeader: boolean;
  /** Branded error page for ALL errors (4xx too) — websites only. */
  brandAllErrors?: boolean;
  /** Lot passthrough: the BACKEND ends this host's public TLS (set via the Pro agent API, admin). */
  tlsPassthrough?: boolean;
  websocket: boolean;
  customHeaders?: Record<string, string> | null;
  basicAuth?: string | null;
  ipWhitelist: string[];
  responseTimeout: number;
  idleTimeout: number;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  keycloakId?: string | null;
  email: string;
  name?: string | null;
  role: UserRole;
  status: UserStatus;
  keycloakRoles: string[];
  useKeycloakRole: boolean;
  lastLoginAt?: string | null;
  lastLoginIp?: string | null;
  loginCount: number;
  failedLoginCount?: number;
  lockedUntil?: string | null;
  passwordChangedAt?: string | null;
  mustChangePassword?: boolean;
  /** Computed by GET /users/:id (the hash itself never leaves the server). */
  hasLocalPassword?: boolean;
  /** Derived from the credentials the account carries (never stored). */
  authProvider?: 'local' | 'sso' | 'linked' | 'pending_sso' | 'none' | 'emergency';
  /** Role an SSO session gets (Keycloak roles when useKeycloakRole); a password session always gets `role`. */
  ssoRole?: UserRole;
  /** False when no login method is valid under the CURRENT flags (locked out). */
  hasAccess?: boolean;
  createdBy?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A DNS provider credential (OVH keys or Cloudflare scoped token). Secrets never leave the API. */
export interface OvhCredential {
  id: string;
  name: string;
  provider: DnsProviderType;
  endpoint?: string | null;
  isActive: boolean;
  lastUsedAt?: string | null;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationChannel {
  id: string;
  name: string;
  type: NotificationChannelType;
  enabled: boolean;
  events: NotificationEvent[];
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpSecure: boolean;
  smtpUser?: string | null;
  emailFrom?: string | null;
  emailTo: string[];
  discordWebhookUrl?: string | null;
  discordUsername?: string | null;
  discordAvatarUrl?: string | null;
  signalApiUrl?: string | null;
  signalSenderNumber?: string | null;
  signalRecipients: string[];
  description?: string | null;
  lastUsedAt?: string | null;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationLog {
  id: string;
  channelId: string;
  event: NotificationEvent;
  subject: string;
  message: string;
  success: boolean;
  error?: string | null;
  recipient?: string | null;
  createdAt: string;
}

export interface AppSettings {
  id: string;
  // ACME / Let's Encrypt
  acmeEmail?: string | null;
  acmeServer: string;
  /** Where the Master's certificates come from (read by Settings › Emission, lot IA-4a B6; switched in its own sub-view). */
  masterTlsSource?: 'TRAEFIK_ACME' | 'CD_FILES';
  acmeChallengeType: AcmeChallengeType;
  dnsProvider?: DnsProviderType | null;
  dnsDelayBeforeCheck: number;
  dnsResolvers: string[];
  /** The hub (emission) credential — L3 name (was ovhCredentialId). */
  acmeCredentialId?: string | null;
  /** Hub zone receiving the `_acme-challenge` CNAME delegations (lot 2 ACME). */
  acmeDelegationZone?: string | null;
  /** Split-DNS S2: Traefik LAN IP the local wildcard records point to. */
  localDnsTargetIp?: string | null;
  /** Split-DNS S3: CIDR ranges allowed by the automatic lan-only middleware. */
  lanRanges?: string[];
  globalpingEnabled?: boolean;
  globalpingTarget?: string | null;
  /** HTTP (default: HTTPS HEAD, latency = TCP connect) or PING (ICMP — fails behind a WAN filtering it). */
  globalpingMode?: 'HTTP' | 'PING';
  /** The token itself never reaches the client — only its presence. */
  globalpingTokenSet?: boolean;
  traefikImage?: string | null;
  metricsScrapeHost?: string | null;
  // Backup
  autoBackupEnabled: boolean;
  autoBackupSchedule: string;
  maxSnapshots: number;
  // Internal DNS
  dnsForwarders: string[];
  dnsLocalSuffixes: string[];
  /** Split-DNS S4: scheduled local-resolution check. */
  localDnsCheckEnabled: boolean;
  localDnsCheckSchedule: string;
  /** Canvas Lot 4: TLS certificate sweep. */
  certCheckEnabled: boolean;
  /** Certificates top refonte lot 2: when the last certificate sweep finished (null: never). */
  certCheckLastRunAt?: string | null;
  certCheckSchedule: string;
  certExpiryWarnDays: number;
  /** Track 2 brique 2-bis: scheduled backend TLS probe + freshness of a probe result (days). */
  backendProbeEnabled?: boolean;
  backendProbeFreshDays?: number;
  // Maintenance
  auditLogRetentionDays: number;
  notifLogRetentionDays: number;
  archivedServicePurgeDays: number;
  emergencyAccessDurationMs: number;
  // Health
  globalHealthCheckIntervalSec: number;
}

export interface AuditLog {
  id: string;
  action: string;
  category: string;
  resourceType: string;
  resourceId: string;
  resourceName?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  message?: string | null;
  error?: string | null;
  createdAt: string;
}

export interface ContainerUpdateConfig {
  id: string;
  enabled: boolean;
  checkSchedule: string;
  autoUpdate: boolean;
  maintenanceWindowEnabled: boolean;
  maintenanceWindowStart: number;
  maintenanceWindowEnd: number;
  notifyOnAvailable: boolean;
  notifyOnUpdate: boolean;
  notifyOnFailure: boolean;
  lastCheckAt?: string | null;
  lastUpdateAt?: string | null;
}

/** Background bulk-update run (POST /container-updates/run-auto-updates, polled by jobId). */
export type AutoUpdateTarget = 'opt-in' | 'all-available';
export interface AutoUpdateJob {
  jobId: string;
  target: AutoUpdateTarget;
  status: 'running' | 'done' | 'error';
  processed: number;
  total: number;
  updated: number;
  current: string | null;
  targets: string[];
  error: string | null;
}

export interface ContainerUpdateLog {
  id: string;
  instanceId: string;
  instanceName: string;
  currentImage: string;
  currentDigest?: string | null;
  newDigest?: string | null;
  updateAvailable: boolean;
  updateApplied: boolean;
  success?: boolean | null;
  error?: string | null;
  checkedAt: string;
  appliedAt?: string | null;
}

export interface CriticalErrorLog {
  id: string;
  service: string;
  operation: string;
  message: string;
  stack?: string | null;
  instanceId?: string | null;
  instanceName?: string | null;
  metadata?: Record<string, unknown> | null;
  severity: ErrorSeverity;
  resolved: boolean;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  occurredAt: string;
}

export interface MiddlewarePreset {
  id: string;
  name: string;
  description?: string | null;
  config: Record<string, unknown>;
  isSystem: boolean;
}
