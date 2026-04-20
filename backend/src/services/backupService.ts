/**
 * Backup Service facade.
 *
 * Since phase 2 this delegates to the unified snapshot modules. New backups
 * are written in the v3 tar.gz format. Listings and restores transparently
 * handle both v3 archives and legacy v1 directories so existing backups on
 * disk keep working.
 */
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import { createSnapshot } from './snapshot/snapshotCreator.js';
import { listSnapshots, readSnapshot, deleteSnapshot, cleanupSnapshots } from './snapshot/snapshotReader.js';
import { restoreSnapshot } from './snapshot/snapshotRestorer.js';
import { exportInstanceConfig } from './backup/backupManager.js';
import type { BackupData, BackupResult, BackupListItem, InstanceExport } from './backup/types.js';
import type { RestoreResult, RestoreStats } from './backup/backupRestorer.js';
import type { SnapshotRestoreStats } from './snapshot/types.js';

export type { BackupData, BackupResult, BackupListItem, InstanceExport };

const BACKUP_DIR: string = process.env.BACKUP_DIR || '/app/backups';
const MAX_BACKUPS: number = parseInt(process.env.MAX_BACKUPS || '10', 10);

let backupInProgress = false;

function toLegacyRestoreStats(s: SnapshotRestoreStats): RestoreStats {
  return {
    domainsCreated: s.domains.created,
    domainsSkipped: s.domains.skipped,
    servicesCreated: s.services.created,
    servicesSkipped: s.services.skipped,
    routesCreated: s.routes.created,
    routesSkipped: s.routes.skipped,
  };
}

class BackupService {
  backupDir: string;
  maxBackups: number;

  constructor() {
    this.backupDir = BACKUP_DIR;
    this.maxBackups = MAX_BACKUPS;
  }

  async createBackup(userId: string | null = null): Promise<BackupResult> {
    if (backupInProgress) throw new Error('A backup is already in progress');
    backupInProgress = true;
    try {
      const created = await createSnapshot(this.backupDir, {
        level: 'full',
        source: userId ? 'manual' : 'scheduled',
        createdBy: userId,
      });
      await cleanupSnapshots(this.backupDir, this.maxBackups);

      await logAudit({
        action: AuditAction.CREATE,
        category: AuditCategory.SYSTEM,
        resourceType: 'Backup',
        resourceId: created.name,
        resourceName: created.name,
        newState: JSON.parse(JSON.stringify(created.manifest.stats)),
        userId,
      });
      console.log(`[BackupService] Created snapshot: ${created.path}`);

      return {
        success: true,
        path: created.path,
        timestamp: created.manifest.createdAt,
        stats: {
          instances: created.manifest.stats.instances,
          domains: created.manifest.stats.domains,
          routes: created.manifest.stats.routes,
          services: created.manifest.stats.services,
        },
      };
    } finally {
      backupInProgress = false;
    }
  }

  async listBackups(): Promise<BackupListItem[]> {
    const items = await listSnapshots(this.backupDir);
    return items.map(i => ({
      name: i.name,
      path: i.path,
      timestamp: i.timestamp,
      size: i.size,
      stats: {
        instances: i.stats.instances,
        domains: i.stats.domains,
        routes: i.stats.routes,
        services: i.stats.services,
      },
    }));
  }

  async getBackup(backupName: string): Promise<BackupData> {
    const loaded = await readSnapshot(this.backupDir, backupName);
    // Return a legacy-compatible shape for existing callers.
    return {
      timestamp: loaded.manifest.createdAt,
      version: String(loaded.manifest.version),
      instances: (loaded.payload.instances || []) as Array<Record<string, unknown>>,
      domains: (loaded.payload.domains || []) as Array<Record<string, unknown>>,
      routes: (loaded.payload.routes || []) as Array<Record<string, unknown>>,
      services: (loaded.payload.services || []) as Array<Record<string, unknown>>,
      middlewarePresets: (loaded.payload.middlewarePresets || []) as Array<Record<string, unknown>>,
    };
  }

  async deleteBackup(backupName: string, userId: string | null = null): Promise<{ success: boolean }> {
    await deleteSnapshot(this.backupDir, backupName);
    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.SYSTEM,
      resourceType: 'Backup',
      resourceId: backupName,
      resourceName: backupName,
      userId,
    });
    console.log(`[BackupService] Deleted backup: ${backupName}`);
    return { success: true };
  }

  async cleanupOldBackups(): Promise<void> {
    return cleanupSnapshots(this.backupDir, this.maxBackups);
  }

  async exportInstanceConfig(instanceId: string): Promise<InstanceExport> {
    return exportInstanceConfig(instanceId);
  }

  async restoreBackup(backupName: string, userId: string | null = null): Promise<RestoreResult> {
    const loaded = await readSnapshot(this.backupDir, backupName);
    const stats = await restoreSnapshot(loaded.payload);

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.SYSTEM,
      resourceType: 'Backup',
      resourceId: backupName,
      resourceName: `restore:${backupName}`,
      newState: JSON.parse(JSON.stringify(stats)),
      userId,
    });
    const legacy = toLegacyRestoreStats(stats);
    console.log(`[BackupService] Restored ${backupName}:`, legacy);
    return { success: true, backupName, stats: legacy };
  }

  /** Return the on-disk archive path for download streaming. */
  async getBackupArchivePath(backupName: string): Promise<string | null> {
    const items = await listSnapshots(this.backupDir);
    const match = items.find(i => i.name === backupName);
    if (!match || match.format !== 'v3-tar') return null;
    return match.path;
  }
}

export default new BackupService();
