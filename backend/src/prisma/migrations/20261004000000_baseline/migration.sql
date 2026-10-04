-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TraefikRole" AS ENUM ('MASTER', 'DISPATCHER');

-- CreateEnum
CREATE TYPE "TraefikStatus" AS ENUM ('RUNNING', 'STOPPED', 'ERROR', 'PENDING');

-- CreateEnum
CREATE TYPE "TransportProtocol" AS ENUM ('TCP', 'UDP');

-- CreateEnum
CREATE TYPE "RoutingMode" AS ENUM ('HTTP', 'HTTPS', 'TCP_PASSTHROUGH', 'UDP_PASSTHROUGH');

-- CreateEnum
CREATE TYPE "DomainProvider" AS ENUM ('OVH', 'CLOUDFLARE', 'MANUAL', 'LOCAL');

-- CreateEnum
CREATE TYPE "DomainSyncStatus" AS ENUM ('OK', 'SYNC_FAILED');

-- CreateEnum
CREATE TYPE "WwwRedirect" AS ENUM ('NONE', 'APEX_TO_WWW', 'WWW_TO_APEX');

-- CreateEnum
CREATE TYPE "CertCheckStatus" AS ENUM ('OK', 'EXPIRING', 'DEFAULT_CERT', 'STAGING', 'ERROR');

-- CreateEnum
CREATE TYPE "LocalCheckStatus" AS ENUM ('OK', 'TXT_MISSING', 'CASCADE_LEAK', 'DNS_DOWN', 'ERROR');

-- CreateEnum
CREATE TYPE "DnsRecordType" AS ENUM ('A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV', 'NS', 'PTR', 'CAA');

-- CreateEnum
CREATE TYPE "DnsRecordStatus" AS ENUM ('SYNCED', 'PENDING', 'ERROR', 'LOCAL_ONLY');

-- CreateEnum
CREATE TYPE "ServiceStatus" AS ENUM ('ONLINE', 'OFFLINE', 'UNKNOWN', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "ServiceType" AS ENUM ('HTTP', 'HTTPS', 'TCP', 'UDP');

-- CreateEnum
CREATE TYPE "HealthCheckMethod" AS ENUM ('TCP', 'HEAD', 'GET', 'ICMP', 'NONE');

-- CreateEnum
CREATE TYPE "LoadBalancerStrategy" AS ENUM ('ROUND_ROBIN', 'WEIGHTED', 'FAILOVER');

-- CreateEnum
CREATE TYPE "RouteType" AS ENUM ('HTTP', 'TCP', 'UDP');

-- CreateEnum
CREATE TYPE "WafMode" AS ENUM ('BLOCK', 'DETECT');

-- CreateEnum
CREATE TYPE "WafLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'PARANOID');

-- CreateEnum
CREATE TYPE "DynHostProvider" AS ENUM ('OVH', 'OVH_API', 'NOIP', 'DYNDNS', 'CLOUDFLARE');

-- CreateEnum
CREATE TYPE "CertificateType" AS ENUM ('LETSENCRYPT', 'NONE');

-- CreateEnum
CREATE TYPE "CertMode" AS ENUM ('DNS_WILDCARD', 'HTTP_PER_HOST');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'SYNC', 'DEPLOY', 'START', 'STOP', 'ERROR', 'LOGIN_FAILED', 'PASSWORD_CHANGE', 'PASSWORD_RESET', 'ACCOUNT_UNLOCK');

-- CreateEnum
CREATE TYPE "AuditCategory" AS ENUM ('TRAEFIK', 'DOMAIN', 'ROUTE', 'DNS', 'OVH', 'SYSTEM', 'AUTH', 'SERVICE');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'OPERATOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'PENDING');

-- CreateEnum
CREATE TYPE "AcmeChallengeType" AS ENUM ('HTTP', 'DNS');

-- CreateEnum
CREATE TYPE "DnsProvider" AS ENUM ('OVH', 'CLOUDFLARE', 'ROUTE53', 'DIGITALOCEAN', 'GANDI');

-- CreateEnum
CREATE TYPE "NotificationChannelType" AS ENUM ('EMAIL', 'DISCORD', 'SIGNAL');

-- CreateEnum
CREATE TYPE "NotificationEvent" AS ENUM ('CONTAINER_UPDATE_AVAILABLE', 'CONTAINER_UPDATED', 'CONTAINER_UPDATE_FAILED', 'CONTAINER_STOPPED', 'CONTAINER_STARTED', 'CERTIFICATE_EXPIRING', 'CERTIFICATE_RENEWED', 'CERTIFICATE_RENEWAL_FAILED', 'BACKUP_COMPLETED', 'BACKUP_FAILED', 'SERVICE_UNHEALTHY', 'SERVICE_RECOVERED', 'SYSTEM_ERROR', 'LOCAL_DNS_BLOCKER_MISSING', 'LOCAL_DNS_LEAK', 'LOCAL_DNS_DOWN', 'CERTIFICATE_DEFAULT_SERVED');

-- CreateEnum
CREATE TYPE "ErrorSeverity" AS ENUM ('WARNING', 'ERROR', 'CRITICAL');

-- CreateTable
CREATE TABLE "TraefikInstance" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "role" "TraefikRole" NOT NULL DEFAULT 'DISPATCHER',
    "status" "TraefikStatus" NOT NULL DEFAULT 'PENDING',
    "autoUpdate" BOOLEAN NOT NULL DEFAULT false,
    "containerName" TEXT NOT NULL,
    "httpPort" INTEGER NOT NULL DEFAULT 80,
    "httpsPort" INTEGER NOT NULL DEFAULT 443,
    "dashboardPort" INTEGER,
    "metricsPort" INTEGER,
    "positionX" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "positionY" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "configDirty" BOOLEAN NOT NULL DEFAULT true,
    "lastConfigAppliedAt" TIMESTAMP(3),
    "dockerEnabled" BOOLEAN NOT NULL DEFAULT false,
    "dockerNetwork" TEXT,
    "dockerExposedByDefault" BOOLEAN NOT NULL DEFAULT false,
    "wafEnabled" BOOLEAN NOT NULL DEFAULT false,
    "wafContainerName" TEXT,
    "wafMode" "WafMode" NOT NULL DEFAULT 'BLOCK',
    "wafLevel" "WafLevel" NOT NULL DEFAULT 'MEDIUM',
    "wafPort" INTEGER NOT NULL DEFAULT 8080,
    "wafExclusions" JSONB NOT NULL DEFAULT '[]',
    "customConfig" TEXT,
    "externalNetworks" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "parentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TraefikInstance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntryPoint" (
    "id" TEXT NOT NULL,
    "traefikId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "port" INTEGER NOT NULL,
    "transport" "TransportProtocol" NOT NULL DEFAULT 'TCP',
    "routingMode" "RoutingMode" NOT NULL DEFAULT 'HTTP',
    "tlsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "certResolver" TEXT,
    "proxyProtocol" BOOLEAN NOT NULL DEFAULT false,
    "forwardedHeaders" BOOLEAN NOT NULL DEFAULT true,
    "readTimeoutSec" INTEGER NOT NULL DEFAULT 600,
    "writeTimeoutSec" INTEGER NOT NULL DEFAULT 0,
    "idleTimeoutSec" INTEGER NOT NULL DEFAULT 180,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EntryPoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TraefikConfig" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "staticConfig" JSONB NOT NULL DEFAULT '{}',
    "dynamicConfig" JSONB NOT NULL DEFAULT '{}',
    "entrypoints" JSONB NOT NULL DEFAULT '[]',
    "acmeEmail" TEXT,
    "acmeStorage" TEXT NOT NULL DEFAULT '/letsencrypt/acme.json',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TraefikConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Domain" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "provider" "DomainProvider" NOT NULL DEFAULT 'MANUAL',
    "syncStatus" "DomainSyncStatus" NOT NULL DEFAULT 'OK',
    "traefikId" TEXT,
    "positionX" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "positionY" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "autoSync" BOOLEAN NOT NULL DEFAULT false,
    "lastSyncAt" TIMESTAMP(3),
    "syncError" TEXT,
    "forceHttps" BOOLEAN NOT NULL DEFAULT true,
    "disableLanOnly" BOOLEAN NOT NULL DEFAULT false,
    "localCheckStatus" "LocalCheckStatus",
    "localCheckedAt" TIMESTAMP(3),
    "certCheckStatus" "CertCheckStatus",
    "certCheckedAt" TIMESTAMP(3),
    "certHost" TEXT,
    "certIssuer" TEXT,
    "certNotAfter" TIMESTAMP(3),
    "certError" TEXT,
    "wwwRedirect" "WwwRedirect" NOT NULL DEFAULT 'NONE',
    "certificateType" "CertificateType" NOT NULL DEFAULT 'LETSENCRYPT',
    "certMode" "CertMode" NOT NULL DEFAULT 'DNS_WILDCARD',
    "wildcardSans" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ovhCredentialId" TEXT,
    "acmeCredentialId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Domain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DnsRecord" (
    "id" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "subdomain" TEXT NOT NULL DEFAULT '@',
    "type" "DnsRecordType" NOT NULL,
    "value" TEXT NOT NULL,
    "ttl" INTEGER NOT NULL DEFAULT 3600,
    "priority" INTEGER,
    "ovhRecordId" TEXT,
    "status" "DnsRecordStatus" NOT NULL DEFAULT 'LOCAL_ONLY',
    "traefikEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DnsRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "ServiceType" NOT NULL DEFAULT 'HTTP',
    "loadBalancer" BOOLEAN NOT NULL DEFAULT false,
    "lbStrategy" "LoadBalancerStrategy" NOT NULL DEFAULT 'ROUND_ROBIN',
    "lbStickySessions" BOOLEAN NOT NULL DEFAULT false,
    "lbCookieName" TEXT,
    "lbHealthCheck" BOOLEAN NOT NULL DEFAULT true,
    "lbHealthPath" TEXT,
    "lbHealthInterval" TEXT NOT NULL DEFAULT '10s',
    "lbHealthTimeout" TEXT NOT NULL DEFAULT '3s',
    "lbPassHostHeader" BOOLEAN NOT NULL DEFAULT true,
    "insecureSkipVerify" BOOLEAN NOT NULL DEFAULT false,
    "status" "ServiceStatus" NOT NULL DEFAULT 'UNKNOWN',
    "lastCheckedAt" TIMESTAMP(3),
    "healthEndpoint" TEXT,
    "healthCheckMethod" "HealthCheckMethod" NOT NULL DEFAULT 'TCP',
    "healthCheckInterval" INTEGER NOT NULL DEFAULT 60,
    "failCount" INTEGER NOT NULL DEFAULT 0,
    "positionX" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "positionY" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "environment" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Backend" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "description" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ephemeral" BOOLEAN NOT NULL DEFAULT false,
    "reachable" BOOLEAN NOT NULL DEFAULT true,
    "lastCheckedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Backend_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceBackend" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "backendId" TEXT NOT NULL,
    "port" INTEGER NOT NULL,
    "protocol" TEXT NOT NULL DEFAULT 'http',
    "weight" INTEGER NOT NULL DEFAULT 1,
    "healthy" BOOLEAN NOT NULL DEFAULT true,
    "lastHealthCheck" TIMESTAMP(3),
    "healthError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceBackend_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Route" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "serviceId" TEXT,
    "type" "RouteType" NOT NULL DEFAULT 'HTTP',
    "subdomain" TEXT NOT NULL DEFAULT '@',
    "pathPrefix" TEXT,
    "serviceUrl" TEXT NOT NULL,
    "serviceName" TEXT,
    "middlewares" JSONB NOT NULL DEFAULT '[]',
    "tlsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "certResolver" TEXT NOT NULL DEFAULT 'letsencrypt',
    "priority" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "stripPrefix" BOOLEAN NOT NULL DEFAULT false,
    "passHostHeader" BOOLEAN NOT NULL DEFAULT true,
    "websocket" BOOLEAN NOT NULL DEFAULT false,
    "customHeaders" JSONB,
    "basicAuth" TEXT,
    "ipWhitelist" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "responseTimeout" INTEGER NOT NULL DEFAULT 0,
    "idleTimeout" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Route_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MiddlewarePreset" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "config" JSONB NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MiddlewarePreset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DynHostConfig" (
    "id" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "provider" "DynHostProvider" NOT NULL,
    "hostname" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastIp" TEXT,
    "lastUpdate" TIMESTAMP(3),
    "lastError" TEXT,
    "checkInterval" INTEGER NOT NULL DEFAULT 300,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DynHostConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OvhCredential" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "provider" "DnsProvider" NOT NULL DEFAULT 'OVH',
    "appKey" TEXT,
    "appSecret" TEXT,
    "consumerKey" TEXT,
    "endpoint" TEXT DEFAULT 'ovh-eu',
    "apiToken" TEXT,
    "zoneApiToken" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastUsedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OvhCredential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcmeChallengeRecord" (
    "id" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "zone" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcmeChallengeRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcmeAccount" (
    "id" TEXT NOT NULL,
    "directory" TEXT NOT NULL,
    "accountKeyEnc" TEXT NOT NULL,
    "accountUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcmeAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "action" "AuditAction" NOT NULL,
    "category" "AuditCategory" NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "resourceName" TEXT,
    "previousState" JSONB,
    "newState" JSONB,
    "userId" TEXT,
    "userEmail" TEXT,
    "userIp" TEXT,
    "message" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "keycloakId" TEXT,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'VIEWER',
    "status" "UserStatus" NOT NULL DEFAULT 'PENDING',
    "keycloakRoles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "useKeycloakRole" BOOLEAN NOT NULL DEFAULT true,
    "canvasZoom" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "canvasPositionX" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "canvasPositionY" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "theme" TEXT NOT NULL DEFAULT 'dark',
    "sidebarCollapsed" BOOLEAN NOT NULL DEFAULT false,
    "lastLoginAt" TIMESTAMP(3),
    "lastLoginIp" TEXT,
    "loginCount" INTEGER NOT NULL DEFAULT 0,
    "emergencyPasswordHash" TEXT,
    "emergencyExpiresAt" TIMESTAMP(3),
    "passwordHash" TEXT,
    "passwordChangedAt" TIMESTAMP(3),
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "onboardingDoneAt" TIMESTAMP(3),
    "checklistHiddenAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "canvasZoom" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "canvasPositionX" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "canvasPositionY" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "theme" TEXT NOT NULL DEFAULT 'dark',
    "sidebarCollapsed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "sid" VARCHAR NOT NULL,
    "sess" JSON NOT NULL,
    "expire" TIMESTAMP(6) NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
);

-- CreateTable
CREATE TABLE "AppSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "acmeEmail" TEXT,
    "acmeServer" TEXT NOT NULL DEFAULT 'https://acme-v02.api.letsencrypt.org/directory',
    "acmeChallengeType" "AcmeChallengeType" NOT NULL DEFAULT 'HTTP',
    "dnsProvider" "DnsProvider",
    "dnsDelayBeforeCheck" INTEGER NOT NULL DEFAULT 30,
    "dnsResolvers" TEXT[] DEFAULT ARRAY['8.8.8.8:53', '1.1.1.1:53']::TEXT[],
    "ovhCredentialId" TEXT,
    "acmeDelegationZone" TEXT,
    "traefikImage" TEXT,
    "metricsScrapeHost" TEXT,
    "localDnsTargetIp" TEXT,
    "lanRanges" TEXT[] DEFAULT ARRAY['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10']::TEXT[],
    "localDnsCheckEnabled" BOOLEAN NOT NULL DEFAULT true,
    "localDnsCheckSchedule" TEXT NOT NULL DEFAULT '0 4 * * *',
    "certCheckEnabled" BOOLEAN NOT NULL DEFAULT true,
    "certCheckSchedule" TEXT NOT NULL DEFAULT '0 5 * * *',
    "certExpiryWarnDays" INTEGER NOT NULL DEFAULT 14,
    "autoBackupEnabled" BOOLEAN NOT NULL DEFAULT true,
    "autoBackupSchedule" TEXT NOT NULL DEFAULT '0 2 * * *',
    "maxSnapshots" INTEGER NOT NULL DEFAULT 10,
    "dnsForwarders" TEXT[] DEFAULT ARRAY['1.1.1.1', '8.8.8.8']::TEXT[],
    "dnsLocalSuffixes" TEXT[] DEFAULT ARRAY['.local', '.lan', '.home', '.internal', '.test', '.localhost']::TEXT[],
    "auditLogRetentionDays" INTEGER NOT NULL DEFAULT 90,
    "notifLogRetentionDays" INTEGER NOT NULL DEFAULT 30,
    "archivedServicePurgeDays" INTEGER NOT NULL DEFAULT 30,
    "emergencyAccessDurationMs" INTEGER NOT NULL DEFAULT 14400000,
    "setupCompletedAt" TIMESTAMP(3),
    "globalHealthCheckIntervalSec" INTEGER NOT NULL DEFAULT 60,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationChannel" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "NotificationChannelType" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "events" "NotificationEvent"[],
    "smtpHost" TEXT,
    "smtpPort" INTEGER,
    "smtpSecure" BOOLEAN NOT NULL DEFAULT false,
    "smtpUser" TEXT,
    "smtpPass" TEXT,
    "emailFrom" TEXT,
    "emailTo" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "discordWebhookUrl" TEXT,
    "discordUsername" TEXT DEFAULT 'Traefik Manager',
    "discordAvatarUrl" TEXT,
    "signalApiUrl" TEXT,
    "signalSenderNumber" TEXT,
    "signalRecipients" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "description" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationLog" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "event" "NotificationEvent" NOT NULL,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "error" TEXT,
    "recipient" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContainerUpdateConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "checkSchedule" TEXT NOT NULL DEFAULT '0 */6 * * *',
    "autoUpdate" BOOLEAN NOT NULL DEFAULT false,
    "maintenanceWindowEnabled" BOOLEAN NOT NULL DEFAULT false,
    "maintenanceWindowStart" INTEGER NOT NULL DEFAULT 2,
    "maintenanceWindowEnd" INTEGER NOT NULL DEFAULT 5,
    "notifyOnAvailable" BOOLEAN NOT NULL DEFAULT true,
    "notifyOnUpdate" BOOLEAN NOT NULL DEFAULT true,
    "notifyOnFailure" BOOLEAN NOT NULL DEFAULT true,
    "lastCheckAt" TIMESTAMP(3),
    "lastUpdateAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContainerUpdateConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContainerUpdateLog" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "instanceName" TEXT NOT NULL,
    "currentImage" TEXT NOT NULL,
    "currentDigest" TEXT,
    "newDigest" TEXT,
    "updateAvailable" BOOLEAN NOT NULL,
    "updateApplied" BOOLEAN NOT NULL DEFAULT false,
    "success" BOOLEAN,
    "error" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appliedAt" TIMESTAMP(3),

    CONSTRAINT "ContainerUpdateLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CriticalErrorLog" (
    "id" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "stack" TEXT,
    "instanceId" TEXT,
    "instanceName" TEXT,
    "metadata" JSONB,
    "severity" "ErrorSeverity" NOT NULL DEFAULT 'ERROR',
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "resolvedAt" TIMESTAMP(3),
    "resolvedBy" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CriticalErrorLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TraefikInstance_name_key" ON "TraefikInstance"("name");

-- CreateIndex
CREATE UNIQUE INDEX "TraefikInstance_containerName_key" ON "TraefikInstance"("containerName");

-- CreateIndex
CREATE INDEX "TraefikInstance_role_idx" ON "TraefikInstance"("role");

-- CreateIndex
CREATE INDEX "TraefikInstance_status_idx" ON "TraefikInstance"("status");

-- CreateIndex
CREATE INDEX "TraefikInstance_configDirty_idx" ON "TraefikInstance"("configDirty");

-- CreateIndex
CREATE INDEX "EntryPoint_traefikId_idx" ON "EntryPoint"("traefikId");

-- CreateIndex
CREATE UNIQUE INDEX "EntryPoint_traefikId_name_key" ON "EntryPoint"("traefikId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "EntryPoint_traefikId_port_transport_key" ON "EntryPoint"("traefikId", "port", "transport");

-- CreateIndex
CREATE UNIQUE INDEX "TraefikConfig_instanceId_key" ON "TraefikConfig"("instanceId");

-- CreateIndex
CREATE UNIQUE INDEX "Domain_name_key" ON "Domain"("name");

-- CreateIndex
CREATE INDEX "Domain_provider_idx" ON "Domain"("provider");

-- CreateIndex
CREATE INDEX "Domain_syncStatus_idx" ON "Domain"("syncStatus");

-- CreateIndex
CREATE INDEX "Domain_acmeCredentialId_idx" ON "Domain"("acmeCredentialId");

-- CreateIndex
CREATE INDEX "Domain_traefikId_idx" ON "Domain"("traefikId");

-- CreateIndex
CREATE INDEX "Domain_certificateType_idx" ON "Domain"("certificateType");

-- CreateIndex
CREATE INDEX "Domain_name_idx" ON "Domain"("name");

-- CreateIndex
CREATE INDEX "DnsRecord_domainId_idx" ON "DnsRecord"("domainId");

-- CreateIndex
CREATE INDEX "DnsRecord_type_idx" ON "DnsRecord"("type");

-- CreateIndex
CREATE UNIQUE INDEX "DnsRecord_domainId_subdomain_type_key" ON "DnsRecord"("domainId", "subdomain", "type");

-- CreateIndex
CREATE INDEX "Service_status_idx" ON "Service"("status");

-- CreateIndex
CREATE INDEX "Service_loadBalancer_idx" ON "Service"("loadBalancer");

-- CreateIndex
CREATE INDEX "Service_archivedAt_idx" ON "Service"("archivedAt");

-- CreateIndex
CREATE INDEX "Service_status_archivedAt_idx" ON "Service"("status", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Backend_name_key" ON "Backend"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Backend_host_key" ON "Backend"("host");

-- CreateIndex
CREATE INDEX "Backend_reachable_idx" ON "Backend"("reachable");

-- CreateIndex
CREATE INDEX "Backend_ephemeral_idx" ON "Backend"("ephemeral");

-- CreateIndex
CREATE INDEX "ServiceBackend_serviceId_idx" ON "ServiceBackend"("serviceId");

-- CreateIndex
CREATE INDEX "ServiceBackend_backendId_idx" ON "ServiceBackend"("backendId");

-- CreateIndex
CREATE INDEX "ServiceBackend_healthy_idx" ON "ServiceBackend"("healthy");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceBackend_serviceId_backendId_port_key" ON "ServiceBackend"("serviceId", "backendId", "port");

-- CreateIndex
CREATE INDEX "Route_domainId_idx" ON "Route"("domainId");

-- CreateIndex
CREATE INDEX "Route_serviceId_idx" ON "Route"("serviceId");

-- CreateIndex
CREATE INDEX "Route_enabled_idx" ON "Route"("enabled");

-- CreateIndex
CREATE INDEX "Route_domainId_enabled_idx" ON "Route"("domainId", "enabled");

-- CreateIndex
CREATE INDEX "Route_serviceId_enabled_idx" ON "Route"("serviceId", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "MiddlewarePreset_name_key" ON "MiddlewarePreset"("name");

-- CreateIndex
CREATE UNIQUE INDEX "DynHostConfig_domainId_key" ON "DynHostConfig"("domainId");

-- CreateIndex
CREATE UNIQUE INDEX "OvhCredential_name_key" ON "OvhCredential"("name");

-- CreateIndex
CREATE UNIQUE INDEX "AcmeChallengeRecord_value_key" ON "AcmeChallengeRecord"("value");

-- CreateIndex
CREATE INDEX "AcmeChallengeRecord_zone_idx" ON "AcmeChallengeRecord"("zone");

-- CreateIndex
CREATE UNIQUE INDEX "AcmeAccount_directory_key" ON "AcmeAccount"("directory");

-- CreateIndex
CREATE INDEX "AuditLog_category_idx" ON "AuditLog"("category");

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");

-- CreateIndex
CREATE INDEX "AuditLog_resourceId_idx" ON "AuditLog"("resourceId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_keycloakId_key" ON "User"("keycloakId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_keycloakId_idx" ON "User"("keycloakId");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE INDEX "User_status_idx" ON "User"("status");

-- CreateIndex
CREATE UNIQUE INDEX "UserPreference_userId_key" ON "UserPreference"("userId");

-- CreateIndex
CREATE INDEX "IDX_session_expire" ON "user_sessions"("expire");

-- CreateIndex
CREATE INDEX "NotificationChannel_type_idx" ON "NotificationChannel"("type");

-- CreateIndex
CREATE INDEX "NotificationChannel_enabled_idx" ON "NotificationChannel"("enabled");

-- CreateIndex
CREATE INDEX "NotificationLog_channelId_idx" ON "NotificationLog"("channelId");

-- CreateIndex
CREATE INDEX "NotificationLog_event_idx" ON "NotificationLog"("event");

-- CreateIndex
CREATE INDEX "NotificationLog_success_idx" ON "NotificationLog"("success");

-- CreateIndex
CREATE INDEX "NotificationLog_createdAt_idx" ON "NotificationLog"("createdAt");

-- CreateIndex
CREATE INDEX "ContainerUpdateLog_instanceId_idx" ON "ContainerUpdateLog"("instanceId");

-- CreateIndex
CREATE INDEX "ContainerUpdateLog_checkedAt_idx" ON "ContainerUpdateLog"("checkedAt");

-- CreateIndex
CREATE INDEX "ContainerUpdateLog_updateAvailable_idx" ON "ContainerUpdateLog"("updateAvailable");

-- CreateIndex
CREATE INDEX "CriticalErrorLog_service_idx" ON "CriticalErrorLog"("service");

-- CreateIndex
CREATE INDEX "CriticalErrorLog_severity_idx" ON "CriticalErrorLog"("severity");

-- CreateIndex
CREATE INDEX "CriticalErrorLog_resolved_idx" ON "CriticalErrorLog"("resolved");

-- CreateIndex
CREATE INDEX "CriticalErrorLog_occurredAt_idx" ON "CriticalErrorLog"("occurredAt");

-- AddForeignKey
ALTER TABLE "TraefikInstance" ADD CONSTRAINT "TraefikInstance_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "TraefikInstance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntryPoint" ADD CONSTRAINT "EntryPoint_traefikId_fkey" FOREIGN KEY ("traefikId") REFERENCES "TraefikInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TraefikConfig" ADD CONSTRAINT "TraefikConfig_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "TraefikInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Domain" ADD CONSTRAINT "Domain_traefikId_fkey" FOREIGN KEY ("traefikId") REFERENCES "TraefikInstance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Domain" ADD CONSTRAINT "Domain_ovhCredentialId_fkey" FOREIGN KEY ("ovhCredentialId") REFERENCES "OvhCredential"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Domain" ADD CONSTRAINT "Domain_acmeCredentialId_fkey" FOREIGN KEY ("acmeCredentialId") REFERENCES "OvhCredential"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DnsRecord" ADD CONSTRAINT "DnsRecord_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceBackend" ADD CONSTRAINT "ServiceBackend_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceBackend" ADD CONSTRAINT "ServiceBackend_backendId_fkey" FOREIGN KEY ("backendId") REFERENCES "Backend"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DynHostConfig" ADD CONSTRAINT "DynHostConfig_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationLog" ADD CONSTRAINT "NotificationLog_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "NotificationChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

