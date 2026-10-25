// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Snapshot Service — single facade for the unified snapshot system.
 *
 * Wraps the `snapshot/` modules and exposes the operations the REST API
 * needs. Replaces the legacy `backupService` conceptually (the old one is
 * still available as a deprecated alias during the transition).
 */
import fs from 'fs/promises';
import path from 'path';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import { createSnapshot, ARCHIVE_MODE } from './snapshot/snapshotCreator.js';
import {
  listSnapshots, readSnapshot, deleteSnapshot, cleanupSnapshots,
  type SnapshotListItem,
} from './snapshot/snapshotReader.js';
import { restoreSnapshot } from './snapshot/snapshotRestorer.js';
import { getSettings } from './appSettingsService.js';
import type {
  SnapshotLevel, SnapshotSource, SnapshotRestoreStats, RestoreOptions,
} from './snapshot/types.js';

const STORAGE_DIR = process.env.BACKUP_DIR || '/app/backups';

/** Default fallback when AppSettings is unavailable. */
const DEFAULT_MAX_SNAPSHOTS = parseInt(process.env.MAX_BACKUPS || '10', 10);

export interface CreateOptions {
  level?: SnapshotLevel;
  source?: SnapshotSource;
  createdBy?: string | null;
}

export interface RestoreResultEnvelope {
  success: boolean;
  name: string;
  stats: SnapshotRestoreStats;
}

let creationInProgress = false;

class SnapshotService {
  storageDir: string;
  maxSnapshots: number;

  constructor() {
    this.storageDir = STORAGE_DIR;
    this.maxSnapshots = DEFAULT_MAX_SNAPSHOTS;
  }

  async create(opts: CreateOptions = {}): Promise<SnapshotListItem> {
    if (creationInProgress) throw new Error('A snapshot is already in progress');
    creationInProgress = true;
    try {
      const created = await createSnapshot(this.storageDir, {
        level: opts.level || 'full',
        source: opts.source || (opts.createdBy ? 'manual' : 'scheduled'),
        createdBy: opts.createdBy ?? null,
      });
      const settings = await getSettings().catch(() => null);
      const max = settings?.maxSnapshots ?? this.maxSnapshots;
      await cleanupSnapshots(this.storageDir, max);

      await logAudit({
        action: AuditAction.CREATE,
        category: AuditCategory.SYSTEM,
        resourceType: 'Snapshot',
        resourceId: created.name,
        resourceName: created.name,
        newState: JSON.parse(JSON.stringify(created.manifest.stats)),
        userId: opts.createdBy ?? null,
      });

      const stat = await fs.stat(created.path);
      return {
        name: created.name,
        path: created.path,
        timestamp: created.manifest.createdAt,
        size: stat.size,
        level: created.manifest.level,
        stats: created.manifest.stats,
      };
    } finally {
      creationInProgress = false;
    }
  }

  async list(level?: SnapshotLevel): Promise<SnapshotListItem[]> {
    const items = await listSnapshots(this.storageDir);
    if (!level) return items;
    return items.filter(i => i.level === level);
  }

  async get(name: string): Promise<SnapshotListItem | null> {
    const items = await this.list();
    return items.find(i => i.name === name) ?? null;
  }

  async restore(
    name: string,
    options: RestoreOptions = {},
    userId: string | null = null
  ): Promise<RestoreResultEnvelope> {
    const loaded = await readSnapshot(this.storageDir, name);
    const stats = await restoreSnapshot(loaded.payload, options);

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.SYSTEM,
      resourceType: 'Snapshot',
      resourceId: name,
      resourceName: `restore:${name}`,
      newState: JSON.parse(JSON.stringify(stats)),
      userId,
    });

    return { success: true, name, stats };
  }

  async delete(name: string, userId: string | null = null): Promise<{ success: boolean }> {
    await deleteSnapshot(this.storageDir, name);
    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.SYSTEM,
      resourceType: 'Snapshot',
      resourceId: name,
      resourceName: name,
      userId,
    });
    return { success: true };
  }

  /** Return the on-disk tar.gz path for download, or null if not found. */
  async downloadPath(name: string): Promise<string | null> {
    const items = await this.list();
    const match = items.find(i => i.name === name);
    return match?.path ?? null;
  }

  /** Persist an uploaded tar.gz buffer into the storage dir. Returns its name. */
  async saveUpload(buffer: Buffer, originalName: string): Promise<string> {
    if (!/\.tar\.gz$/.test(originalName)) {
      throw new Error('Upload must be a .tar.gz archive');
    }
    const safe = originalName.replace(/[^\w\-.]/g, '_');
    const destPath = path.join(this.storageDir, safe);
    await fs.mkdir(this.storageDir, { recursive: true });
    await fs.writeFile(destPath, buffer);
    await fs.chmod(destPath, ARCHIVE_MODE); // F3: like a created archive
    // Validate by trying to read it; if malformed the reader throws.
    await readSnapshot(this.storageDir, safe);
    return safe;
  }
}

export default new SnapshotService();
