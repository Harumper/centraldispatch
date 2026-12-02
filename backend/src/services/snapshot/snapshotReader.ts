// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Read snapshot archives from disk. Only the v3 tar.gz format is supported:
 * manifest.json + data.json (optionally AES-GCM encrypted for level=full).
 */
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { x as extractTar } from 'tar';
import { extractionFilter, assertContained } from './archiveGuard.js';
import type { SnapshotManifest, SnapshotPayload, SnapshotStats } from './types.js';
import { decryptSnapshotData } from './snapshotCrypto.js';

export interface LoadedSnapshot {
  name: string;
  path: string;
  manifest: SnapshotManifest;
  payload: SnapshotPayload;
}

export interface SnapshotListItem {
  name: string;
  path: string;
  timestamp: string;
  size: number;
  level: string;
  stats: SnapshotStats;
}

function sha256(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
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

async function readArchive(name: string, fullPath: string): Promise<LoadedSnapshot> {
  const tmpDir = path.join(path.dirname(fullPath), `.read-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  await fs.mkdir(tmpDir, { recursive: true });
  try {
    // archiveGuard: links, non-regular entries and paths leaving the root are never written (tar `filter`, before
    // any write); the archive is then rejected as a whole, and the extracted tree re-checked.
    const root = await fs.realpath(tmpDir);
    const refusals: string[] = [];
    await extractTar({ file: fullPath, cwd: root, filter: extractionFilter(root, refusals) });
    if (refusals.length > 0) throw new Error(`Snapshot rejected: ${refusals[0]}`);
    await assertContained(root);
    const manifestRaw = await fs.readFile(path.join(tmpDir, 'manifest.json'), 'utf-8');
    const manifest = JSON.parse(manifestRaw) as SnapshotManifest;
    const dataRaw = await loadDataJson(tmpDir, manifest);
    const computed = sha256(dataRaw);
    if (manifest.checksum.algorithm === 'sha256' && manifest.checksum.data !== computed) {
      throw new Error(`Snapshot checksum mismatch for ${name}: manifest=${manifest.checksum.data}, computed=${computed}`);
    }
    const payload = JSON.parse(dataRaw) as SnapshotPayload;
    return { name, path: fullPath, manifest, payload };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

/** Read a snapshot by archive filename. */
export async function readSnapshot(storageDir: string, name: string): Promise<LoadedSnapshot> {
  const fullPath = path.join(storageDir, name);
  const stat = await fs.stat(fullPath);
  if (!stat.isFile() || !name.endsWith('.tar.gz')) {
    throw new Error(`Unrecognized snapshot entry: ${name}`);
  }
  return readArchive(name, fullPath);
}

async function listEntry(storageDir: string, fileName: string): Promise<SnapshotListItem | null> {
  try {
    const loaded = await readArchive(fileName, path.join(storageDir, fileName));
    const stat = await fs.stat(loaded.path);
    return {
      name: loaded.name,
      path: loaded.path,
      timestamp: loaded.manifest.createdAt,
      size: stat.size,
      level: loaded.manifest.level,
      stats: loaded.manifest.stats,
    };
  } catch {
    return null;
  }
}

/** List every snapshot in the storage directory, newest first. */
export async function listSnapshots(storageDir: string): Promise<SnapshotListItem[]> {
  await fs.mkdir(storageDir, { recursive: true });
  const entries = await fs.readdir(storageDir, { withFileTypes: true });
  const out: SnapshotListItem[] = [];
  for (const e of entries) {
    if (e.isFile() && e.name.endsWith('.tar.gz')) {
      const item = await listEntry(storageDir, e.name);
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
