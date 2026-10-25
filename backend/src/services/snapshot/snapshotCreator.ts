// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Write a v3 snapshot archive: tar.gz containing `manifest.json`, `data.json`,
 * and optionally per-instance configs under `instances/<name>/`.
 */
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { create as createTar } from 'tar';
import yaml from 'js-yaml';
import { collectSnapshot, type SnapshotCollectionResult } from './snapshotCollector.js';
import { encryptSnapshotData } from './snapshotCrypto.js';
import {
  CURRENT_SNAPSHOT_VERSION,
  type SnapshotLevel,
  type SnapshotManifest,
  type SnapshotSource,
} from './types.js';

/** F3: owner read-write, the directory's group (cd-backups, inherited through its setgid bit) read, nobody else. */
export const ARCHIVE_MODE = 0o640;

export interface CreateSnapshotOptions {
  level?: SnapshotLevel;
  source?: SnapshotSource;
  createdBy?: string | null;
}

export interface CreatedSnapshot {
  name: string;
  path: string;
  manifest: SnapshotManifest;
}

function sha256(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/** Serialize the collected payload deterministically so the checksum is stable. */
function serializeData(data: SnapshotCollectionResult['payload']): string {
  return JSON.stringify(data, null, 2);
}

/**
 * Write per-instance configs to a staging directory, ready to be tar'd.
 * Returns the list of file paths relative to the staging dir.
 */
async function writeInstanceConfigs(
  stagingDir: string,
  instances: SnapshotCollectionResult['instances']
): Promise<string[]> {
  const written: string[] = [];
  for (const instance of instances) {
    if (!instance.config) continue;
    const instanceDir = path.join(stagingDir, 'instances', instance.containerName);
    await fs.mkdir(instanceDir, { recursive: true });
    if (instance.config.staticConfig) {
      const p = path.join(instanceDir, 'traefik.yml');
      await fs.writeFile(p, yaml.dump(instance.config.staticConfig));
      written.push(path.relative(stagingDir, p));
    }
    if (instance.config.dynamicConfig) {
      const p = path.join(instanceDir, 'dynamic.yml');
      await fs.writeFile(p, yaml.dump(instance.config.dynamicConfig));
      written.push(path.relative(stagingDir, p));
    }
  }
  return written;
}

/**
 * Create a v3 snapshot archive. Returns the archive metadata.
 *
 * File layout on disk (inside `storageDir`):
 *   snapshot-<iso>.tar.gz
 */
export async function createSnapshot(
  storageDir: string,
  options: CreateSnapshotOptions = {}
): Promise<CreatedSnapshot> {
  const level: SnapshotLevel = options.level || 'full';
  const source: SnapshotSource = options.source || 'manual';

  const collected = await collectSnapshot(level);
  const dataJson = serializeData(collected.payload);
  const checksum = sha256(dataJson);

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const name = `snapshot-${timestamp}.tar.gz`;
  const archivePath = path.join(storageDir, name);

  await fs.mkdir(storageDir, { recursive: true });

  // Build a staging directory that mirrors the final archive layout.
  const stagingDir = path.join(storageDir, `.staging-${timestamp}`);
  await fs.mkdir(stagingDir, { recursive: true });

  const manifest: SnapshotManifest = {
    version: CURRENT_SNAPSHOT_VERSION,
    createdAt: new Date().toISOString(),
    level,
    source,
    createdBy: options.createdBy ?? null,
    checksum: { algorithm: 'sha256', data: checksum },
    stats: collected.stats,
  };

  try {
    let payloadFile: string;
    if (level === 'full') {
      const enc = encryptSnapshotData(dataJson);
      await fs.writeFile(path.join(stagingDir, 'data.json.enc'), enc.ciphertext);
      manifest.encryption = {
        algorithm: 'aes-256-gcm',
        kdf: 'scrypt',
        salt: enc.salt,
        iv: enc.iv,
        authTag: enc.authTag,
      };
      payloadFile = 'data.json.enc';
    } else {
      await fs.writeFile(path.join(stagingDir, 'data.json'), dataJson);
      payloadFile = 'data.json';
    }
    await fs.writeFile(path.join(stagingDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    const instanceFiles = await writeInstanceConfigs(stagingDir, collected.instances);

    const entries = ['manifest.json', payloadFile, ...instanceFiles];
    await createTar(
      { gzip: true, cwd: stagingDir, file: archivePath, portable: true },
      entries
    );
    await fs.chmod(archivePath, ARCHIVE_MODE);
  } finally {
    await fs.rm(stagingDir, { recursive: true, force: true });
  }

  return { name, path: archivePath, manifest };
}
