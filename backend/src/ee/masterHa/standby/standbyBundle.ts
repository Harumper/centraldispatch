// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Étape 5 — the DATA-PLANE bundle of a Master, what a standby host mirrors: its static config
 * (traefik.yml), its dynamic directory (*.yml: generated, custom, tls) and the certificate files it
 * serves (/certs/cd/*.crt|*.key). A CLOSED list: never the database, the agents' CA, ENCRYPTION_KEY
 * nor any other file — a path outside it is refused both when listing and when fetching. Keys are
 * mirrored 0600 (they travel on the standby agent's mTLS channel, the compromise of mirrored HA).
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { CONFIG_BASE_PATH } from '../../../services/traefik/dockerClient.js';
import { certsSubdir } from '../../../services/certSocle/master/certFiles.js';

export interface BundleFile { path: string; sha256: string; mode: number; size: number }
export interface Bundle { root: string; digest: string; files: BundleFile[] }

/** The only paths a standby may ever receive (relative to its mirror root/<master>). */
export const MIRROR_PATH = /^(?:traefik\.yml|dynamic\/[A-Za-z0-9._-]+\.yml|certs\/cd\/[A-Za-z0-9._-]+\.(?:crt|key))$/;
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

function source(master: string, rel: string): string {
  if (!MIRROR_PATH.test(rel)) throw new Error(`not a data-plane path: ${rel}`);
  return rel.startsWith('certs/cd/') ? path.join(certsSubdir(), rel.slice('certs/cd/'.length)) : path.join(CONFIG_BASE_PATH, master, rel);
}

async function listDir(dir: string, re: RegExp): Promise<string[]> {
  return (await fs.readdir(dir).catch(() => [] as string[])).filter((f) => re.test(f)).sort();
}

/** The manifest of a Master's data plane, as it is on disk now. */
export async function buildBundle(master: string): Promise<Bundle> {
  const rels = [
    'traefik.yml',
    ...(await listDir(path.join(CONFIG_BASE_PATH, master, 'dynamic'), /^[A-Za-z0-9._-]+\.yml$/)).map((f) => `dynamic/${f}`),
    ...(await listDir(certsSubdir(), /^[A-Za-z0-9._-]+\.(?:crt|key)$/)).map((f) => `certs/cd/${f}`),
  ];
  const files: BundleFile[] = [];
  for (const rel of rels) {
    const data = await fs.readFile(source(master, rel)).catch(() => null);
    if (data) files.push({ path: rel, sha256: sha(data), mode: rel.endsWith('.key') ? 0o600 : 0o644, size: data.length });
  }
  return { root: master, files, digest: digestOf(files) };
}

/** Order-independent digest of a manifest — the agent computes the same over what it holds. */
export function digestOf(files: Array<{ path: string; sha256: string }>): string {
  return sha([...files].sort((a, b) => (a.path < b.path ? -1 : 1)).map((f) => `${f.path}\0${f.sha256}\n`).join(''));
}

/** Contents of the requested data-plane files (base64), refusing anything outside the closed list. */
export async function readBundleFiles(master: string, paths: string[]): Promise<Array<{ path: string; content: string }>> {
  if (paths.length > 500) throw new Error('too many files');
  const out: Array<{ path: string; content: string }> = [];
  for (const rel of [...new Set(paths)]) out.push({ path: rel, content: (await fs.readFile(source(master, rel))).toString('base64') });
  return out;
}
