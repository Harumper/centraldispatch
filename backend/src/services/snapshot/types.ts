/**
 * Unified snapshot payload format.
 *
 * A snapshot is a collection of optional record buckets. Every bucket is
 * self-contained and can be restored independently. The restorer walks buckets
 * in topological order (instances → backends → domains → services → routes → …).
 *
 * `version` follows the internal snapshot schema. Legacy backups (v1) are
 * adapted on read; new snapshots emit v3.
 */
export interface SnapshotPayload {
  version?: number;
  timestamp?: string;
  level?: SnapshotLevel;
  instances?: Record<string, unknown>[];
  entryPoints?: Record<string, unknown>[];
  backends?: Record<string, unknown>[];
  domains?: Record<string, unknown>[];
  services?: Record<string, unknown>[];
  routes?: Record<string, unknown>[];
  middlewarePresets?: Record<string, unknown>[];
}

export type SnapshotLevel = 'full' | 'config' | 'metadata';

export type SnapshotSource = 'manual' | 'scheduled' | 'import';

export const CURRENT_SNAPSHOT_VERSION = 3;

/**
 * Canonical manifest.json shape (v3). Stored alongside `data.json` inside the
 * tar.gz archive. The checksum lets us detect corruption on read.
 */
export interface SnapshotManifest {
  version: number;
  createdAt: string;
  level: SnapshotLevel;
  source: SnapshotSource;
  createdBy: string | null;
  checksum: {
    algorithm: 'sha256';
    data: string;
  };
  stats: SnapshotStats;
}

export interface SnapshotStats {
  instances: number;
  entryPoints: number;
  backends: number;
  domains: number;
  services: number;
  routes: number;
  middlewarePresets: number;
}

export function emptySnapshotStats(): SnapshotStats {
  return {
    instances: 0, entryPoints: 0, backends: 0,
    domains: 0, services: 0, routes: 0, middlewarePresets: 0,
  };
}

export type RestoreStrategy = 'merge' | 'replace';

export interface RestoreOptions {
  strategy?: RestoreStrategy;
  dryRun?: boolean;
  /** Default Traefik instance for records that don't specify one. */
  defaultTraefikId?: string | null;
}

export interface RestoreCounter {
  created: number;
  updated: number;
  skipped: number;
}

export interface SnapshotRestoreStats {
  instances: RestoreCounter;
  entryPoints: RestoreCounter;
  backends: RestoreCounter;
  domains: RestoreCounter;
  services: RestoreCounter;
  routes: RestoreCounter;
  middlewarePresets: RestoreCounter;
}

export function emptyCounter(): RestoreCounter {
  return { created: 0, updated: 0, skipped: 0 };
}

export function emptyStats(): SnapshotRestoreStats {
  return {
    instances: emptyCounter(),
    entryPoints: emptyCounter(),
    backends: emptyCounter(),
    domains: emptyCounter(),
    services: emptyCounter(),
    routes: emptyCounter(),
    middlewarePresets: emptyCounter(),
  };
}

/**
 * Backends nested inside a service record, as written by backupCreator.
 * Legacy (v1) entries may also appear with {host, port} directly.
 */
export interface SnapshotServiceBackendEntry {
  backendId?: string;
  host?: string;
  port?: number;
  protocol?: string;
  weight?: number;
}
