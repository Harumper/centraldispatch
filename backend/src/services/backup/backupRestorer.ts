import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { getBackup } from './backupManager.js';
import { restoreSnapshot } from '../snapshot/snapshotRestorer.js';
import type { BackupData } from './types.js';
import type { SnapshotPayload, SnapshotRestoreStats } from '../snapshot/types.js';

/**
 * Legacy stats shape kept for the current `/backups/:name/restore` API.
 * Summarizes the unified stats into the fields the frontend already expects.
 */
export interface RestoreStats {
  domainsCreated: number;
  domainsSkipped: number;
  servicesCreated: number;
  servicesSkipped: number;
  routesCreated: number;
  routesSkipped: number;
}

export interface RestoreResult {
  success: boolean;
  backupName: string;
  stats: RestoreStats;
}

function toLegacyStats(s: SnapshotRestoreStats): RestoreStats {
  return {
    domainsCreated: s.domains.created,
    domainsSkipped: s.domains.skipped,
    servicesCreated: s.services.created,
    servicesSkipped: s.services.skipped,
    routesCreated: s.routes.created,
    routesSkipped: s.routes.skipped,
  };
}

/** Adapt a legacy BackupData (v1) payload into the unified snapshot shape. */
function toSnapshotPayload(data: BackupData): SnapshotPayload {
  return {
    version: 1,
    timestamp: data.timestamp,
    instances: data.instances,
    domains: data.domains,
    services: data.services,
    routes: data.routes,
    middlewarePresets: data.middlewarePresets,
  };
}

/**
 * Restore a backup by name (merge mode): add missing records, keep existing.
 * Delegates to the unified snapshot restorer.
 */
export async function restoreBackup(
  backupDir: string,
  backupName: string,
  userId: string | null = null
): Promise<RestoreResult> {
  const data = await getBackup(backupDir, backupName);
  const stats = await restoreSnapshot(toSnapshotPayload(data));

  await logAudit({
    action: AuditAction.CREATE,
    category: AuditCategory.SYSTEM,
    resourceType: 'Backup',
    resourceId: backupName,
    resourceName: `restore:${backupName}`,
    newState: JSON.parse(JSON.stringify(stats)),
    userId,
  });

  const legacy = toLegacyStats(stats);
  console.log(`[BackupService] Restored ${backupName}:`, legacy);
  return { success: true, backupName, stats: legacy };
}
