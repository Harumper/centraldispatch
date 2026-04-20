/**
 * Collect DB records into a SnapshotPayload.
 *
 * Level `full` includes everything currently captured by the legacy backup.
 * Redaction for `config`/`metadata` levels is added in phase 3.
 */
import prisma from '../../config/database.js';
import type { SnapshotLevel, SnapshotPayload, SnapshotStats } from './types.js';
import { emptySnapshotStats } from './types.js';

export interface SnapshotCollectionResult {
  payload: SnapshotPayload;
  stats: SnapshotStats;
  /** Per-instance configs needed to write instances/<name>/{traefik,dynamic}.yml */
  instances: Array<{
    containerName: string;
    config: { staticConfig?: unknown; dynamicConfig?: unknown } | null;
  }>;
}

export async function collectSnapshot(level: SnapshotLevel = 'full'): Promise<SnapshotCollectionResult> {
  const instances = await prisma.traefikInstance.findMany({
    include: { entryPoints: true, config: true },
  });

  const domains = await prisma.domain.findMany();
  const routes = await prisma.route.findMany({
    include: { domain: { select: { name: true } } },
  });
  const services = await prisma.service.findMany({
    include: { backends: { include: { backend: true } } },
  });
  const backends = await prisma.backend.findMany();
  const presets = await prisma.middlewarePreset.findMany();

  const payload: SnapshotPayload = {
    version: 3,
    timestamp: new Date().toISOString(),
    level,
    instances: instances.map(i => ({
      name: i.name,
      role: i.role,
      containerName: i.containerName,
      httpPort: i.httpPort,
      httpsPort: i.httpsPort,
      dashboardPort: i.dashboardPort,
      dockerNetwork: i.dockerNetwork,
      wafEnabled: i.wafEnabled,
      parentId: i.parentId,
      entryPoints: i.entryPoints.map(ep => ({
        name: ep.name,
        port: ep.port,
        transport: ep.transport,
        tlsEnabled: ep.tlsEnabled,
      })),
    })),
    backends: backends.map(b => ({
      name: b.name,
      host: b.host,
      description: b.description,
      tags: b.tags,
    })),
    domains: domains.map(d => ({
      name: d.name,
      description: d.description,
      provider: d.provider,
      certificateType: d.certificateType,
      traefikId: d.traefikId,
      wildcardSans: d.wildcardSans,
    })),
    services: services.map(s => ({
      name: s.name,
      description: s.description,
      type: s.type,
      protocol: s.protocol,
      loadBalancer: s.loadBalancer,
      lbStrategy: s.lbStrategy,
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
    })),
    middlewarePresets: presets.map(p => ({
      name: p.name,
      description: p.description,
      config: p.config,
      isSystem: p.isSystem,
    })),
  };

  const stats: SnapshotStats = {
    ...emptySnapshotStats(),
    instances: payload.instances?.length ?? 0,
    entryPoints: instances.reduce((n, i) => n + i.entryPoints.length, 0),
    backends: payload.backends?.length ?? 0,
    domains: payload.domains?.length ?? 0,
    services: payload.services?.length ?? 0,
    routes: payload.routes?.length ?? 0,
    middlewarePresets: payload.middlewarePresets?.length ?? 0,
  };

  return {
    payload,
    stats,
    instances: instances.map(i => ({ containerName: i.containerName, config: i.config })),
  };
}
