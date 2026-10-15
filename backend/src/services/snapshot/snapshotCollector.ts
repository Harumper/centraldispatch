// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Collect DB records into a SnapshotPayload, gated by snapshot level.
 *
 *   metadata → business records only (domains, routes, services, presets).
 *              Suitable for sharing or documentation. No secrets.
 *
 *   config   → adds instances, entryPoints, backends. Instance configs
 *              (staticConfig / dynamicConfig) are stripped because they may
 *              carry credentials inside middlewares. No secrets leak.
 *
 *   full     → adds users, ovhCredentials, dynhostConfigs,
 *              and raw instance configs. The resulting `data.json` MUST be
 *              encrypted at rest (enforced in snapshotCreator).
 */
import prisma from '../../config/database.js';
import type { SnapshotLevel, SnapshotPayload, SnapshotStats } from './types.js';
import { emptySnapshotStats } from './types.js';
import { collectFullExtras } from './snapshotCollectorFull.js';

export interface SnapshotCollectionResult {
  payload: SnapshotPayload;
  stats: SnapshotStats;
  /** Per-instance configs. Populated only for level=full. */
  instances: Array<{
    containerName: string;
    config: { staticConfig?: unknown; dynamicConfig?: unknown } | null;
  }>;
}

async function collectMetadataBuckets(): Promise<Partial<SnapshotPayload>> {
  const [domains, routes, services, presets, dnsRecords] = await Promise.all([
    prisma.domain.findMany({ include: { traefik: { select: { name: true } }, dnsCredential: { select: { name: true } }, acmeCredential: { select: { name: true } } } }),
    prisma.route.findMany({ include: { domain: { select: { name: true } } } }),
    prisma.service.findMany({ include: { backends: { include: { backend: true } } } }),
    prisma.middlewarePreset.findMany(),
    prisma.dnsRecord.findMany({ include: { domain: { select: { name: true } } } }),
  ]);
  return {
    // DNS records: identity (domainName, subdomain, type); ovhRecordId/status are sync runtime.
    dnsRecords: dnsRecords.map(r => ({
      domainName: r.domain.name,
      subdomain: r.subdomain,
      type: r.type,
      value: r.value,
      ttl: r.ttl,
      priority: r.priority,
      traefikEnabled: r.traefikEnabled,
    })),
    domains: domains.map(d => ({
      name: d.name,
      description: d.description,
      provider: d.provider,
      certificateType: d.certificateType,
      certMode: d.certMode,
      // FKs are restored BY NAME (a fresh database has new ids); the raw ids stay
      // for restores onto the same database.
      traefikId: d.traefikId,
      traefikName: d.traefik?.name ?? null,
      wildcardSans: d.wildcardSans,
      // Aligned on what restoreDomain already accepts (was dropped on capture).
      wwwRedirect: d.wwwRedirect,
      forceHttps: d.forceHttps,
      autoSync: d.autoSync,
      // Brique 4: the domain's own WAF (a restore must not silently drop a domain's filtering)
      wafEnabled: d.wafEnabled, wafMode: d.wafMode, wafLevel: d.wafLevel, wafExclusions: d.wafExclusions,
      positionX: d.positionX,
      positionY: d.positionY,
      // Snapshot keys kept as `ovhCredential*` (pre-L3 snapshots); the row field is dnsCredentialId.
      ovhCredentialId: d.dnsCredentialId,
      ovhCredentialName: d.dnsCredential?.name ?? null,
      acmeCredentialId: d.acmeCredentialId,
      acmeCredentialName: d.acmeCredential?.name ?? null,
    })),
    services: services.map(s => ({
      name: s.name,
      description: s.description,
      type: s.type,
      loadBalancer: s.loadBalancer,
      lbStrategy: s.lbStrategy,
      lbStickySessions: s.lbStickySessions,
      lbCookieName: s.lbCookieName,
      lbHealthCheck: s.lbHealthCheck,
      lbHealthPath: s.lbHealthPath,
      lbHealthInterval: s.lbHealthInterval,
      lbHealthTimeout: s.lbHealthTimeout,
      lbPassHostHeader: s.lbPassHostHeader,
      // Level-1 backend encryption: without it a restored https backend breaks (x509).
      insecureSkipVerify: s.insecureSkipVerify,
      // Monitoring + classification + canvas position. Runtime state (status,
      // lastCheckedAt, failCount) and archivedAt are deliberately NOT captured:
      // a restored service comes back active.
      healthEndpoint: s.healthEndpoint,
      healthCheckMethod: s.healthCheckMethod,
      healthCheckInterval: s.healthCheckInterval,
      tags: s.tags,
      environment: s.environment,
      positionX: s.positionX,
      positionY: s.positionY,
      backends: s.backends.map(j => ({
        host: j.backend.host,
        port: j.port,
        protocol: j.protocol,
        weight: j.weight,
      })),
    })),
    routes: routes.map(r => ({
      name: r.name,
      domainName: r.domain.name,
      serviceName: r.serviceName,
      subdomain: r.subdomain,
      pathPrefix: r.pathPrefix,
      type: r.type,
      serviceUrl: r.serviceUrl,
      enabled: r.enabled,
      tlsEnabled: r.tlsEnabled,
      stripPrefix: r.stripPrefix,
      websocket: r.websocket,
      certResolver: r.certResolver,
      // Behaviour + security fields (Json values captured as-is, no re-encoding).
      priority: r.priority,
      passHostHeader: r.passHostHeader,
      brandAllErrors: r.brandAllErrors,
      middlewares: r.middlewares,
      customHeaders: r.customHeaders,
      basicAuth: r.basicAuth,
      ipWhitelist: r.ipWhitelist,
      responseTimeout: r.responseTimeout,
      idleTimeout: r.idleTimeout,
    })),
    middlewarePresets: presets.map(p => ({
      name: p.name,
      description: p.description,
      config: p.config,
      isSystem: p.isSystem,
    })),
  };
}

async function collectConfigBuckets(): Promise<Partial<SnapshotPayload> & {
  rawInstances: Array<{ containerName: string; config: { staticConfig?: unknown; dynamicConfig?: unknown } | null }>;
}> {
  const [instances, backends] = await Promise.all([
    prisma.traefikInstance.findMany({ include: { entryPoints: true, config: true, parent: { select: { name: true } } } }),
    prisma.backend.findMany(),
  ]);
  return {
    instances: instances.map(i => ({
      name: i.name,
      description: i.description,
      role: i.role,
      containerName: i.containerName,
      httpPort: i.httpPort,
      httpsPort: i.httpsPort,
      dashboardPort: i.dashboardPort,
      metricsPort: i.metricsPort,
      dockerEnabled: i.dockerEnabled,
      dockerNetwork: i.dockerNetwork,
      dockerExposedByDefault: i.dockerExposedByDefault,
      // WAF settings + exclusions, custom.yml, external networks, auto-update,
      // canvas position. Runtime (status, configDirty, lastConfigAppliedAt,
      // wafContainerName) is deliberately NOT captured.
      wafEnabled: i.wafEnabled,
      wafMode: i.wafMode,
      wafLevel: i.wafLevel,
      wafPort: i.wafPort,
      wafExclusions: i.wafExclusions,
      customConfig: i.customConfig,
      externalNetworks: i.externalNetworks,
      autoUpdate: i.autoUpdate,
      positionX: i.positionX,
      positionY: i.positionY,
      parentId: i.parentId,
      parentName: i.parent?.name ?? null,
      // All 12 functional entrypoint fields (were 4): restored as nested creates.
      entryPoints: i.entryPoints.map(ep => ({
        name: ep.name,
        port: ep.port,
        transport: ep.transport,
        routingMode: ep.routingMode,
        tlsEnabled: ep.tlsEnabled,
        certResolver: ep.certResolver,
        proxyProtocol: ep.proxyProtocol,
        forwardedHeaders: ep.forwardedHeaders,
        readTimeoutSec: ep.readTimeoutSec,
        writeTimeoutSec: ep.writeTimeoutSec,
        idleTimeoutSec: ep.idleTimeoutSec,
        description: ep.description,
      })),
    })),
    backends: backends.map(b => ({
      name: b.name,
      host: b.host,
      description: b.description,
      tags: b.tags,
      ephemeral: b.ephemeral,
    })),
    rawInstances: instances.map(i => ({ containerName: i.containerName, config: i.config })),
  };
}

export async function collectSnapshot(level: SnapshotLevel = 'full'): Promise<SnapshotCollectionResult> {
  const payload: SnapshotPayload = {
    version: 3,
    timestamp: new Date().toISOString(),
    level,
  };

  Object.assign(payload, await collectMetadataBuckets());

  let instanceConfigs: SnapshotCollectionResult['instances'] = [];
  if (level === 'config' || level === 'full') {
    const cfg = await collectConfigBuckets();
    payload.instances = cfg.instances;
    payload.backends = cfg.backends;
    if (level === 'full') instanceConfigs = cfg.rawInstances;
  }

  if (level === 'full') {
    Object.assign(payload, await collectFullExtras());
  }

  const stats: SnapshotStats = {
    ...emptySnapshotStats(),
    instances: payload.instances?.length ?? 0,
    entryPoints: (payload.instances || [])
      .reduce((n, i) => n + ((i.entryPoints as unknown[] | undefined)?.length ?? 0), 0),
    backends: payload.backends?.length ?? 0,
    domains: payload.domains?.length ?? 0,
    services: payload.services?.length ?? 0,
    routes: payload.routes?.length ?? 0,
    dnsRecords: payload.dnsRecords?.length ?? 0,
    middlewarePresets: payload.middlewarePresets?.length ?? 0,
    users: payload.users?.length ?? 0,
    ovhCredentials: payload.ovhCredentials?.length ?? 0,
    dynhostConfigs: payload.dynhostConfigs?.length ?? 0,
  };

  return { payload, stats, instances: instanceConfigs };
}
