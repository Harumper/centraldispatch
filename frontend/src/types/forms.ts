import type {
  TraefikRole,
  TransportProtocol,
  RoutingMode,
  DomainProvider,
  CertificateType,
  WwwRedirect,
  DynHostProvider,
  ServiceType,
  HealthCheckMethod,
  LoadBalancerStrategy,
  RouteType,
  NotificationChannelType,
  NotificationEvent,
  AcmeChallengeType,
  DnsProviderType,
} from './models';

export interface InstanceFormData {
  name: string;
  description: string;
  role: TraefikRole;
  containerName: string;
  httpPort: number;
  httpsPort: number;
  dashboardPort: number | '';
  parentId: string;
  dockerEnabled: boolean;
  dockerNetwork: string;
  dockerExposedByDefault: boolean;
}

export interface EntryPointFormData {
  name: string;
  port: number | '';
  transport: TransportProtocol;
  routingMode: RoutingMode;
  tlsEnabled: boolean;
  certResolver: string;
  proxyProtocol: boolean;
  forwardedHeaders: boolean;
  readTimeoutSec: number | '';
  writeTimeoutSec: number | '';
  idleTimeoutSec: number | '';
  description: string;
}

export interface DomainFormData {
  name: string;
  description: string;
  provider: DomainProvider;
  traefikId: string;
  forceHttps: boolean;
  wwwRedirect: WwwRedirect;
  certificateType: CertificateType;
  wildcardSans: string;
  ovhCredentialId: string;
  autoSync: boolean;
}

export interface DynHostFormData {
  provider: DynHostProvider;
  hostname: string;
  username: string;
  password: string;
  enabled: boolean;
  checkInterval: number;
}

export interface ServiceFormData {
  name: string;
  description: string;
  host: string;
  port: number | '';
  type: ServiceType;
  protocol: string;
  loadBalancer: boolean;
  lbStrategy: LoadBalancerStrategy;
  lbStickySessions: boolean;
  lbCookieName: string;
  lbHealthCheck: boolean;
  lbHealthPath: string;
  lbHealthInterval: string;
  lbHealthTimeout: string;
  lbPassHostHeader: boolean;
  healthEndpoint: string;
  healthCheckMethod: HealthCheckMethod;
  healthCheckInterval: number;
  tags: string;
  environment: string;
}

export interface RouteFormData {
  name: string;
  domainId: string;
  serviceId: string;
  type: RouteType;
  subdomain: string;
  pathPrefix: string;
  serviceUrl: string;
  serviceName: string;
  tlsEnabled: boolean;
  certResolver: string;
  priority: number;
  enabled: boolean;
  stripPrefix: boolean;
  passHostHeader: boolean;
  websocket: boolean;
}

export interface NotificationChannelFormData {
  name: string;
  type: NotificationChannelType;
  enabled: boolean;
  events: NotificationEvent[];
  description: string;
  // Email
  smtpHost: string;
  smtpPort: number | '';
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  emailFrom: string;
  emailTo: string;
  // Discord
  discordWebhookUrl: string;
  discordUsername: string;
  discordAvatarUrl: string;
  // Signal
  signalApiUrl: string;
  signalSenderNumber: string;
  signalRecipients: string;
}

export interface SettingsFormData {
  acmeEmail: string;
  acmeServer: string;
  acmeChallengeType: AcmeChallengeType;
  dnsProvider: DnsProviderType | '';
  dnsDelayBeforeCheck: number;
  dnsResolvers: string;
  ovhCredentialId: string;
  defaultCertResolver: string;
}
