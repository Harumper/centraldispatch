/**
 * Read snapshot archives from disk.
 *
 * Accepts two formats:
 *  - v3: tar.gz with `manifest.json` + `data.json` (checksum-validated)
 *  - v1: legacy backup directory `backup-<ts>/backup.json` (converted in-memory)
 *
 * Both return a unified `LoadedSnapshot` so downstream code (restorer, API)
 * doesn't need to care about the on-disk format.
 */
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { x as extractTar } from 'tar';
import type { SnapshotManifest, SnapshotPayload, SnapshotStats } from './types.js';
import { emptySnapshotStats } from './types.js';
import { decryptSnapshotData } from './snapshotCrypto.js';

export interface LoadedSnapshot {
  name: string;
  path: string;
  format: 'v1-dir' | 'v3-tar';
  manifest: SnapshotManifest;
  payload: SnapshotPayload;
}

export interface SnapshotListItem {
  name: string;
  path: string;
  format: 'v1-dir' | 'v3-tar';
  timestamp: string;
  size: number;
  level: string;
  stats: SnapshotStats;
}

function sha256(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/** Minimal manifest synthesis for v1 legacy directories. */
function synthesizeV1Manifest(data: Record<string, unknown>, stat: { size: number }): SnapshotManifest {
  const stats: SnapshotStats = {
    ...emptySnapshotStats(),
    instances: ((data.instances as unknown[]) || []).length,
    domains: ((data.domains as unknown[]) || []).length,
    services: ((data.services as unknown[]) || []).length,
    routes: ((data.routes as unknown[]) || []).length,
    middlewarePresets: ((data.middlewarePresets as unknown[]) || []).length,
  };
  return {
    version: 1,
    createdAt: (data.timestamp as string) || new Date(0).toISOString(),
    level: 'full',
    source: 'scheduled',
    createdBy: null,
    checksum: { algorithm: 'sha256', data: '' },
    stats,
  };
}

async function readV1Directory(name: string, fullPath: string): Promise<LoadedSnapshot> {
  const metaPath = path.join(fullPath, 'backup.json');
  const content = await fs.readFile(metaPath, 'utf-8');
  const data = JSON.parse(content) as Record<string, unknown>;
  const stat = await fs.stat(metaPath);
  const manifest = synthesizeV1Manifest(data, stat);
  const payload: SnapshotPayload = {
    version: 1,
    timestamp: data.timestamp as string,
    instances: data.instances as Record<string, unknown>[],
    domains: data.domains as Record<string, unknown>[],
    services: data.services as Record<string, unknown>[],
    routes: data.routes as Record<string, unknown>[],
    middlewarePresets: data.middlewarePresets as Record<string, unknown>[],
  };
  return { name, path: fullPath, format: 'v1-dir', manifest, payload };
}

async function loadDataJson(tmpDir: string, manifest: SnapshotManifest): Promise<string> {
  if (manifest.encryption) {
    const encPath = path.join(tmpDir, 'data.json.enc');
    const ciphertext = await fs.readFile(encPath);
    return decryptSnapshotData(ciphertext, {
      salt: manifest.encryption.salt,
      iv: manifest.encryption.iv,
      authTag: manifest.encryption.authTag,
    });
  }
  return fs.readFile(path.join(tmpDir, 'data.json'), 'utf-8');
}

/**
 * Decompression limits (tar-bomb protection). A full-level snapshot rarely
 * exceeds a few MB in memory; 200 MB + 5k entries is well above any legit
 * case but shuts down zip bombs that expand thousands of times their size.
 */
const MAX_DECOMPRESSED_BYTES = 200 * 1024 * 1024;
const MAX_ENTRIES = 5000;

async function readV3Archive(name: string, fullPath: string): Promise<LoadedSnapshot> {
  // Extract to a temp directory, then read manifest + (optionally decrypt) data.
  const tmpDir = path.join(path.dirname(fullPath), `.read-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  await fs.mkdir(tmpDir, { recursive: true });
  try {
    let totalBytes = 0;
    let entryCount = 0;
    await extractTar({
      file: fullPath,
      cwd: tmpDir,
      onentry: entry => {
        entryCount++;
        if (entryCount > MAX_ENTRIES) {
          throw new Error(`Snapshot rejected: too many entries (> ${MAX_ENTRIES})`);
        }
        const declared = typeof entry.size === 'number' ? entry.size : 0;
        totalBytes += declared;
        if (totalBytes > MAX_DECOMPRESSED_BYTES) {
          throw new Error(`Snapshot rejected: decompressed size exceeds ${MAX_DECOMPRESSED_BYTES} bytes`);
        }
        // Defensive: absolute paths or parent-escapes should never reach us
        // because `tar` normalizes by default, but fail loudly if they do.
        if (path.isAbsolute(entry.path) || entry.path.includes('..')) {
          throw new Error(`Snapshot rejected: unsafe entry path "${entry.path}"`);
        }
      },
    });
    const manifestRaw = await fs.readFile(path.join(tmpDir, 'manifest.json'), 'utf-8');
    const manifest = JSON.parse(manifestRaw) as SnapshotManifest;
    const dataRaw = await loadDataJson(tmpDir, manifest);
    const computed = sha256(dataRaw);
    if (manifest.checksum.algorithm === 'sha256' && manifest.checksum.data !== computed) {
      throw new Error(`Snapshot checksum mismatch for ${name}: manifest=${manifest.checksum.data}, computed=${computed}`);
    }
    const payload = JSON.parse(dataRaw) as SnapshotPayload;
    return { name, path: fullPath, format: 'v3-tar', manifest, payload };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

/** Read a snapshot by directory entry name (either a v1 dir or a v3 tar.gz file). */
export async function readSnapshot(storageDir: string, name: string): Promise<LoadedSnapshot> {
  const fullPath = path.join(storageDir, name);
  const stat = await fs.stat(fullPath);
  if (stat.isDirectory() && name.startsWith('backup-')) return readV1Directory(name, fullPath);
  if (stat.isFile() && name.endsWith('.tar.gz')) return readV3Archive(name, fullPath);
  throw new Error(`Unrecognized snapshot entry: ${name}`);
}

async function listV3Entry(storageDir: string, fileName: string): Promise<SnapshotListItem | null> {
  try {
    const loaded = await readV3Archive(fileName, path.join(storageDir, fileName));
    const stat = await fs.stat(loaded.path);
    return {
      name: loaded.name,
      path: loaded.path,
      format: 'v3-tar',
      timestamp: loaded.manifest.createdAt,
      size: stat.size,
      level: loaded.manifest.level,
      stats: loaded.manifest.stats,
    };
  } catch {
    return null;
  }
}

async function listV1Entry(storageDir: string, dirName: string): Promise<SnapshotListItem | null> {
  try {
    const loaded = await readV1Directory(dirName, path.join(storageDir, dirName));
    const stat = await fs.stat(path.join(loaded.path, 'backup.json'));
    return {
      name: loaded.name,
      path: loaded.path,
      format: 'v1-dir',
      timestamp: loaded.manifest.createdAt,
      size: stat.size,
      level: loaded.manifest.level,
      stats: loaded.manifest.stats,
    };
  } catch {
    return null;
  }
}

/** List every snapshot (v1 and v3) in the storage directory, newest first. */
export async function listSnapshots(storageDir: string): Promise<SnapshotListItem[]> {
  await fs.mkdir(storageDir, { recursive: true });
  const entries = await fs.readdir(storageDir, { withFileTypes: true });
  const out: SnapshotListItem[] = [];
  for (const e of entries) {
    if (e.isFile() && e.name.endsWith('.tar.gz')) {
      const item = await listV3Entry(storageDir, e.name);
      if (item) out.push(item);
    } else if (e.isDirectory() && e.name.startsWith('backup-')) {
      const item = await listV1Entry(storageDir, e.name);
      if (item) out.push(item);
    }
  }
  return out.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

/** Delete a snapshot (file or directory). */
export async function deleteSnapshot(storageDir: string, name: string): Promise<void> {
  const fullPath = path.join(storageDir, name);
  await fs.rm(fullPath, { recursive: true, force: true });
}

/** Apply a max-count retention policy, deleting the oldest. */
export async function cleanupSnapshots(storageDir: string, maxCount: number): Promise<void> {
  const items = await listSnapshots(storageDir);
  if (items.length <= maxCount) return;
  for (const item of items.slice(maxCount)) {
    await deleteSnapshot(storageDir, item.name);
  }
}
