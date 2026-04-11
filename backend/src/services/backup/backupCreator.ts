import fs from 'fs/promises';
import path from 'path';
import yaml from 'js-yaml';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import type { BackupResult, BackupData } from './types.js';

/**
 * Collect all data from the database for a backup snapshot.
 */
async function collectBackupData(): Promise<BackupData> {
  const backup: BackupData = {
    timestamp: new Date().toISOString(),
    version: '1.0',
    instances: [],
    domains: [],
    routes: [],
    services: [],
    middlewarePresets: []
  };

  // Export Traefik instances
  const instances = await prisma.traefikInstance.findMany({
    include: {
      entryPoints: true,
      config: true
    }
  });

  backup.instances = instances.map(i => ({
    id: i.id,
    name: i.name,
    role: i.role,
    containerName: i.containerName,
    httpPort: i.httpPort,
    httpsPort: i.httpsPort,
    dashboardPort: i.dashboardPort,
    dockerNetwork: i.dockerNetwork,
    wafEnabled: i.wafEnabled,
    wafMode: i.wafMode,
    wafLevel: i.wafLevel,
    parentId: i.parentId,
    entryPoints: i.entryPoints.map(ep => ({
      name: ep.name,
      transport: ep.transport,
      port: ep.port,
      tlsEnabled: ep.tlsEnabled
    })),
    staticConfig: i.config?.staticConfig,
    dynamicConfig: i.config?.dynamicConfig
  }));

  // Export domains
  const domains = await prisma.domain.findMany({
    include: {
      localCertificate: true
    }
  });

  backup.domains = domains.map(d => ({
    id: d.id,
    name: d.name,
    description: d.description,
    provider: d.provider,
    status: d.status,
    traefikId: d.traefikId,
    certificateType: d.certificateType,
    wildcardSans: d.wildcardSans
  }));

  // Export routes
  const routes = await prisma.route.findMany({
    include: {
      domain: { select: { name: true } }
    }
  });

  backup.routes = routes.map(r => ({
    id: r.id,
    name: r.name,
    domainId: r.domainId,
    domainName: r.domain.name,
    subdomain: r.subdomain,
    pathPrefix: r.pathPrefix,
    type: r.type,
    serviceUrl: r.serviceUrl,
    enabled: r.enabled,
    tlsEnabled: r.tlsEnabled,
    stripPrefix: r.stripPrefix,
    websocket: r.websocket,
    wafEnabled: r.wafEnabled,
    wafMode: r.wafMode,
    wafLevel: r.wafLevel,
    middlewares: r.middlewares
  }));

  // Export services
  const services = await prisma.service.findMany({
    include: {
      backends: { include: { backend: true } }
    }
  });

  backup.services = services.map(s => ({
    id: s.id,
    name: s.name,
    description: s.description,
    type: s.type,
    loadBalancer: s.loadBalancer,
    lbHealthCheck: s.lbHealthCheck,
    backends: s.backends.map(j => ({
      backendId: j.backendId,
      host: j.backend.host,
      port: j.port,
      protocol: j.protocol,
      weight: j.weight,
      healthy: j.healthy
    }))
  }));

  // Export middleware presets
  const presets = await prisma.middlewarePreset.findMany();
  backup.middlewarePresets = presets.map(p => ({
    name: p.name,
    description: p.description,
    config: p.config,
    isSystem: p.isSystem
  }));

  return backup;
}

/**
 * Write backup data to disk as JSON, YAML, and per-instance config files.
 */
async function writeBackupFiles(
  backupPath: string,
  backup: BackupData,
  instances: Array<{ containerName: string; config: { staticConfig?: unknown; dynamicConfig?: unknown } | null }>
): Promise<void> {
  await fs.writeFile(
    path.join(backupPath, 'backup.json'),
    JSON.stringify(backup, null, 2)
  );

  await fs.writeFile(
    path.join(backupPath, 'backup.yaml'),
    yaml.dump(backup)
  );

  // Export individual configs for each instance
  for (const instance of instances) {
    if (instance.config) {
      const instanceDir = path.join(backupPath, 'instances', instance.containerName);
      await fs.mkdir(instanceDir, { recursive: true });

      if (instance.config.staticConfig) {
        await fs.writeFile(
          path.join(instanceDir, 'traefik.yml'),
          yaml.dump(instance.config.staticConfig)
        );
      }

      if (instance.config.dynamicConfig) {
        await fs.writeFile(
          path.join(instanceDir, 'dynamic.yml'),
          yaml.dump(instance.config.dynamicConfig)
        );
      }
    }
  }
}

let backupInProgress = false;

/**
 * Create a full backup of all Traefik configurations.
 */
async function createBackup(
  backupDir: string,
  cleanupFn: () => Promise<void>,
  userId: string | null = null
): Promise<BackupResult> {
  if (backupInProgress) {
    throw new Error('A backup is already in progress');
  }
  backupInProgress = true;

  try {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `backup-${timestamp}`);

  await fs.mkdir(backupPath, { recursive: true });

  const backup = await collectBackupData();

  // Fetch instances with config for writing individual config files
  const instances = await prisma.traefikInstance.findMany({
    include: { config: true }
  });

  await writeBackupFiles(backupPath, backup, instances);

  // Cleanup old backups
  await cleanupFn();

  // Audit log
  await logAudit({
    action: AuditAction.CREATE,
    category: AuditCategory.SYSTEM,
    resourceType: 'Backup',
    resourceId: timestamp,
    resourceName: `backup-${timestamp}`,
    newState: {
      instances: backup.instances.length,
      domains: backup.domains.length,
      routes: backup.routes.length
    },
    userId
  });

  console.log(`[BackupService] Created backup: ${backupPath}`);

  return {
    success: true,
    path: backupPath,
    timestamp,
    stats: {
      instances: backup.instances.length,
      domains: backup.domains.length,
      routes: backup.routes.length,
      services: backup.services.length
    }
  };
  } finally {
    backupInProgress = false;
  }
}

export { createBackup, collectBackupData, writeBackupFiles };
