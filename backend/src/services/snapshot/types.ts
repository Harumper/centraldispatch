// SPDX-License-Identifier: AGPL-3.0-or-later
import type prisma from '../../config/database.js';
/**
 * Unified snapshot payload format.
 *
 * A snapshot is a collection of optional record buckets. Every bucket is
 * self-contained and can be restored independently. The restorer walks buckets
 * in topological order (instances → backends → domains → services → routes → …).
 *
 * `version` follows the internal snapshot schema. Current format is v3.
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
  dnsRecords?: Record<string, unknown>[];
  middlewarePresets?: Record<string, unknown>[];
  // Sensitive buckets — only present in level=full. The data.json is
  // AES-256-GCM encrypted at rest when these are included.
  users?: Record<string, unknown>[];
  ovhCredentials?: Record<string, unknown>[];
  /** Legacy bucket (mkcert removed): still accepted in old archives, ignored on restore. */
  localCertificates?: Record<string, unknown>[];
  dynhostConfigs?: Record<string, unknown>[];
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
  /**
   * Present when the `data.json` payload is encrypted (required for level=full).
   * Scrypt(ENCRYPTION_KEY, salt) → 32-byte key; AES-256-GCM(iv) produces
   * ciphertext + authTag. Manifest stays unencrypted so listings still work.
   */
  encryption?: {
    algorithm: 'aes-256-gcm';
    kdf: 'scrypt';
    salt: string;   // hex
    iv: string;     // hex
    authTag: string; // hex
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
  dnsRecords: number;
  middlewarePresets: number;
  users: number;
  ovhCredentials: number;
  dynhostConfigs: number;
}

export function emptySnapshotStats(): SnapshotStats {
  return {
    instances: 0, entryPoints: 0, backends: 0,
    domains: 0, services: 0, routes: 0, dnsRecords: 0, middlewarePresets: 0,
    users: 0, ovhCredentials: 0, dynhostConfigs: 0,
  };
}

/** Merge only: missing records are created, existing ones kept. (`replace` was accepted but never implemented — removed.) */
export type RestoreStrategy = 'merge';

export interface RestoreOptions {
  strategy?: RestoreStrategy;
  dryRun?: boolean;
  /** Restore targets an EMPTY database; a non-empty one needs an explicit confirmation. */
  confirmed?: boolean;
  /** Default Traefik instance for records that don't specify one. */
  defaultTraefikId?: string | null;
}

/**
 * Our (extended) Prisma client or its interactive-transaction client: every restorer/matcher runs on
 * it. Derived from the real client so the topology-events extension type carries over; the omitted
 * keys are Prisma's own ITX deny list (what a transaction client lacks).
 */
export type Db = Omit<typeof prisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

/** Cross-record id maps, keyed by natural name — the ONLY way FKs are resolved. */
export interface RestoreIdMaps {
  domains: Map<string, string>;
  services: Map<string, string>;
  instances: Map<string, string>;
  ovhCredentials: Map<string, string>;
}

export interface RestoreCounter {
  created: number;
  skipped: number;
}

export interface SnapshotRestoreStats {
  instances: RestoreCounter;
  entryPoints: RestoreCounter;
  backends: RestoreCounter;
  domains: RestoreCounter;
  services: RestoreCounter;
  routes: RestoreCounter;
  dnsRecords: RestoreCounter;
  middlewarePresets: RestoreCounter;
  users: RestoreCounter;
  ovhCredentials: RestoreCounter;
  dynhostConfigs: RestoreCounter;
}

export function emptyCounter(): RestoreCounter {
  return { created: 0, skipped: 0 };
}

export function emptyStats(): SnapshotRestoreStats {
  return {
    instances: emptyCounter(),
    entryPoints: emptyCounter(),
    backends: emptyCounter(),
    domains: emptyCounter(),
    services: emptyCounter(),
    routes: emptyCounter(),
    dnsRecords: emptyCounter(),
    middlewarePresets: emptyCounter(),
    users: emptyCounter(),
    ovhCredentials: emptyCounter(),
    dynhostConfigs: emptyCounter(),
  };
}

/**
 * Backends nested inside a service record in a snapshot payload.
 * Snapshots carry `{host, port, protocol, weight}` — host is the unique key
 * that lets the restorer upsert the Backend row before wiring the junction.
 */
export interface SnapshotServiceBackendEntry {
  backendId?: string;
  host?: string;
  port?: number;
  protocol?: string;
  weight?: number;
}
