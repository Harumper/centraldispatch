import { createBackup } from './backup/backupCreator.js';
import {
  listBackups,
  getBackup,
  deleteBackup,
  cleanupOldBackups,
  exportInstanceConfig
} from './backup/backupManager.js';
import { restoreBackup, type RestoreResult } from './backup/backupRestorer.js';
import type { BackupData, BackupResult, BackupListItem, InstanceExport } from './backup/types.js';

// Re-export types for consumers
export type { BackupData, BackupResult, BackupListItem, InstanceExport };

const BACKUP_DIR: string = process.env.BACKUP_DIR || '/app/backups';
const MAX_BACKUPS: number = parseInt(process.env.MAX_BACKUPS || '10', 10);

/**
 * Backup Service facade - delegates to backup/ helper modules.
 */
class BackupService {
  backupDir: string;
  maxBackups: number;

  constructor() {
    this.backupDir = BACKUP_DIR;
    this.maxBackups = MAX_BACKUPS;
  }

  async createBackup(userId: string | null = null): Promise<BackupResult> {
    return createBackup(
      this.backupDir,
      () => this.cleanupOldBackups(),
      userId
    );
  }

  async listBackups(): Promise<BackupListItem[]> {
    return listBackups(this.backupDir);
  }

  async getBackup(backupName: string): Promise<BackupData> {
    return getBackup(this.backupDir, backupName);
  }

  async deleteBackup(backupName: string, userId: string | null = null): Promise<{ success: boolean }> {
    return deleteBackup(this.backupDir, backupName, userId);
  }

  async cleanupOldBackups(): Promise<void> {
    return cleanupOldBackups(this.backupDir, this.maxBackups);
  }

  async exportInstanceConfig(instanceId: string): Promise<InstanceExport> {
    return exportInstanceConfig(instanceId);
  }

  async restoreBackup(backupName: string, userId: string | null = null): Promise<RestoreResult> {
    return restoreBackup(this.backupDir, backupName, userId);
  }
}

export default new BackupService();
