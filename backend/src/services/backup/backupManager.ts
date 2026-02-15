import fs from 'fs/promises';
import path from 'path';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import type { BackupData, BackupListItem, InstanceExport } from './types.js';

/**
 * List available backups from the backup directory.
 */
async function listBackups(backupDir: string): Promise<BackupListItem[]> {
  try {
    await fs.mkdir(backupDir, { recursive: true });
    const entries = await fs.readdir(backupDir, { withFileTypes: true });

    const backups: BackupListItem[] = [];
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name.startsWith('backup-')) {
        const backupPath = path.join(backupDir, entry.name);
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

    return backups.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  } catch (error: unknown) {
    console.error('[BackupService] Error listing backups:', error instanceof Error ? error.message : String(error));
    return [];
  }
}

/**
 * Get full backup details by name.
 */
async function getBackup(backupDir: string, backupName: string): Promise<BackupData> {
  const metaPath = path.join(backupDir, backupName, 'backup.json');

  try {
    const content = await fs.readFile(metaPath, 'utf-8');
    return JSON.parse(content);
  } catch {
    throw new Error(`Backup not found: ${backupName}`);
  }
}

/**
 * Delete a backup by name.
 */
async function deleteBackup(
  backupDir: string,
  backupName: string,
  userId: string | null = null
): Promise<{ success: boolean }> {
  const backupPath = path.join(backupDir, backupName);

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
  } catch (error: unknown) {
    throw new Error(`Failed to delete backup: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Remove old backups that exceed the maximum count.
 */
async function cleanupOldBackups(backupDir: string, maxBackups: number): Promise<void> {
  const backups = await listBackups(backupDir);

  if (backups.length > maxBackups) {
    const toDelete = backups.slice(maxBackups);
    for (const backup of toDelete) {
      try {
        await fs.rm(backup.path, { recursive: true, force: true });
        console.log(`[BackupService] Cleaned up old backup: ${backup.name}`);
      } catch (error: unknown) {
        console.error(`[BackupService] Failed to cleanup ${backup.name}:`, error instanceof Error ? error.message : String(error));
      }
    }
  }
}

/**
 * Export a single instance's configuration.
 */
async function exportInstanceConfig(instanceId: string): Promise<InstanceExport> {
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

export { listBackups, getBackup, deleteBackup, cleanupOldBackups, exportInstanceConfig };
