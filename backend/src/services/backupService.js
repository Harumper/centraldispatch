import fs from 'fs/promises';
import path from 'path';
import yaml from 'js-yaml';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';

// Backup directory
const BACKUP_DIR = process.env.BACKUP_DIR || '/app/backups';
const MAX_BACKUPS = parseInt(process.env.MAX_BACKUPS || '10', 10);

/**
 * Backup Service - Automatic configuration backups
 */
class BackupService {
  constructor() {
    this.backupDir = BACKUP_DIR;
    this.maxBackups = MAX_BACKUPS;
  }

  /**
   * Create a backup of all Traefik configurations
   */
  async createBackup(userId = null) {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(this.backupDir, `backup-${timestamp}`);

    await fs.mkdir(backupPath, { recursive: true });

    const backup = {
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
      traefikImage: i.traefikImage,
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
        protocol: ep.protocol,
        port: ep.port,
        httpRedirect: ep.httpRedirect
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
        backends: true
      }
    });

    backup.services = services.map(s => ({
      id: s.id,
      name: s.name,
      description: s.description,
      type: s.type,
      loadBalancer: s.loadBalancer,
      healthCheck: s.healthCheck,
      backends: s.backends.map(b => ({
        url: b.url,
        weight: b.weight,
        enabled: b.enabled
      }))
    }));

    // Export middleware presets
    const presets = await prisma.middlewarePreset.findMany();
    backup.middlewarePresets = presets.map(p => ({
      name: p.name,
      description: p.description,
      type: p.type,
      config: p.config,
      isBuiltIn: p.isBuiltIn
    }));

    // Write backup files
    await fs.writeFile(
      path.join(backupPath, 'backup.json'),
      JSON.stringify(backup, null, 2)
    );

    await fs.writeFile(
      path.join(backupPath, 'backup.yaml'),
      yaml.dump(backup)
    );

    // Also export individual configs for each instance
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

    // Cleanup old backups
    await this.cleanupOldBackups();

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
  }

  /**
   * List available backups
   */
  async listBackups() {
    try {
      await fs.mkdir(this.backupDir, { recursive: true });
      const entries = await fs.readdir(this.backupDir, { withFileTypes: true });

      const backups = [];
      for (const entry of entries) {
        if (entry.isDirectory() && entry.name.startsWith('backup-')) {
          const backupPath = path.join(this.backupDir, entry.name);
          const metaPath = path.join(backupPath, 'backup.json');

          try {
            const stat = await fs.stat(metaPath);
            const content = await fs.readFile(metaPath, 'utf-8');
            const meta = JSON.parse(content);

            backups.push({
              name: entry.name,
              path: backupPath,
              timestamp: meta.timestamp,
              size: stat.size,
              stats: {
                instances: meta.instances?.length || 0,
                domains: meta.domains?.length || 0,
                routes: meta.routes?.length || 0
              }
            });
          } catch {
            // Skip invalid backups
          }
        }
      }

      return backups.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    } catch (error) {
      console.error('[BackupService] Error listing backups:', error.message);
      return [];
    }
  }

  /**
   * Get backup details
   */
  async getBackup(backupName) {
    const backupPath = path.join(this.backupDir, backupName);
    const metaPath = path.join(backupPath, 'backup.json');

    try {
      const content = await fs.readFile(metaPath, 'utf-8');
      return JSON.parse(content);
    } catch (error) {
      throw new Error(`Backup not found: ${backupName}`);
    }
  }

  /**
   * Delete a backup
   */
  async deleteBackup(backupName, userId = null) {
    const backupPath = path.join(this.backupDir, backupName);

    try {
      await fs.rm(backupPath, { recursive: true, force: true });

      await logAudit({
        action: AuditAction.DELETE,
        category: AuditCategory.SYSTEM,
        resourceType: 'Backup',
        resourceId: backupName,
        resourceName: backupName,
        userId
      });

      console.log(`[BackupService] Deleted backup: ${backupName}`);
      return { success: true };
    } catch (error) {
      throw new Error(`Failed to delete backup: ${error.message}`);
    }
  }

  /**
   * Cleanup old backups (keep only MAX_BACKUPS)
   */
  async cleanupOldBackups() {
    const backups = await this.listBackups();

    if (backups.length > this.maxBackups) {
      const toDelete = backups.slice(this.maxBackups);
      for (const backup of toDelete) {
        try {
          await fs.rm(backup.path, { recursive: true, force: true });
          console.log(`[BackupService] Cleaned up old backup: ${backup.name}`);
        } catch (error) {
          console.error(`[BackupService] Failed to cleanup ${backup.name}:`, error.message);
        }
      }
    }
  }

  /**
   * Export single instance config as YAML
   */
  async exportInstanceConfig(instanceId) {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId },
      include: {
        config: true,
        entryPoints: true,
        domains: {
          include: {
            routes: true
          }
        }
      }
    });

    if (!instance) {
      throw new Error('Instance not found');
    }

    return {
      name: instance.name,
      containerName: instance.containerName,
      staticConfig: instance.config?.staticConfig,
      dynamicConfig: instance.config?.dynamicConfig,
      entryPoints: instance.entryPoints,
      domains: instance.domains.map(d => ({
        name: d.name,
        routes: d.routes.length
      }))
    };
  }
}

export default new BackupService();
