// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot 2 — materialization of CD's certificates as files for the Master:
 * <CERTS_DIR>/cd/<name>-<fingerprint>.crt|.key on the API side = /certs/cd/… inside the Master
 * (C4: mounted on the Master only). A RENEWED certificate gets a NEW file name (its fingerprint),
 * so tls.yml changes and Traefik hot-reloads it — Traefik watches its config files, not the
 * certificate files. Key 0600 / directory 0700, owned by the Traefik runtime UID. Stale files are
 * pruned only AFTER the new tls.yml is written (a reload in between must never point at a removed
 * file). Only CENTRAL, still-valid certificates of the current ACME directory are served.
 */
import path from 'node:path';
import fs from 'node:fs/promises';
import prisma from '../../../config/database.js';
import { acmeDirectory } from '../certDirectory.js';
import { centralKey } from '../certStore.js';
import { baseOf } from '../certNames.js';
import { TRAEFIK_RUN_UID, TRAEFIK_RUN_GID } from '../../traefik/composeGenerator.js';
import type { ServedFile } from './fileTls.js';

export const SUBDIR = 'cd';
/** <CERTS_DIR>/cd, read at call time (CERTS_DIR = the API-side mount of HOST_CERTS_PATH). */
export const certsSubdir = () => path.join(process.env.CERTS_DIR || '/app/certs', SUBDIR);
export const MASTER_CERTS_DIR = `/certs/${SUBDIR}`;

/** Does a certificate holding `names` cover `host`? (exact, or a `*.` wildcard of one label) */
export function covers(names: string[], host: string): boolean {
  const h = host.toLowerCase();
  return names.some((n) => n === h || (n.startsWith('*.') && h.endsWith(n.slice(1)) && !h.slice(0, -(n.length - 1)).includes('.')));
}

/** CD's OWN certificates (lot C3: never a consumer's — an agent's key is pushed to its agent only, never materialized for the Master, its standby hosts or a Dispatcher). */
export async function servedRows(now: Date = new Date()) {
  return prisma.issuedCertificate.findMany({
    where: { directory: acmeDirectory(), custody: 'CENTRAL', owner: '', keyEnc: { not: null }, notAfter: { gt: now } },
    orderBy: { nameKey: 'asc' },
  });
}

const fileBase = (names: string[], fingerprint: string) =>
  `${baseOf(names[0]).replace(/[^a-z0-9.-]/gi, '_')}-${fingerprint.slice(0, 12)}`;

async function own(p: string, mode: number) {
  await fs.chmod(p, mode).catch(() => {});
  await fs.chown(p, TRAEFIK_RUN_UID, TRAEFIK_RUN_GID).catch(() => {}); // best effort (the API runs as root in its image)
}

/** Where the files are seen by the instance (`mount`) and which certificates it gets (lot 5: a Dispatcher, its domains only). */
export interface MaterializeScope { mount: string; select?: (names: string[]) => boolean }
const MASTER_SCOPE: MaterializeScope = { mount: MASTER_CERTS_DIR };

/** The files an instance is served, as it sees them — no disk access (the config generation). */
export async function servedFiles(scope: MaterializeScope, now: Date = new Date()): Promise<ServedFile[]> {
  return (await servedRows(now)).filter((r) => !scope.select || scope.select(r.names)).map((r) => {
    const base = fileBase(r.names, r.fingerprint);
    return { names: r.names, certFile: `${scope.mount}/${base}.crt`, keyFile: `${scope.mount}/${base}.key` };
  });
}

/** Write the served certificates; returns their paths as the instance sees them, and `prune` for the stale files. */
export async function materializeCertFiles(dir: string = certsSubdir(), now: Date = new Date(), scope: MaterializeScope = MASTER_SCOPE): Promise<{ served: ServedFile[]; prune: () => Promise<void> }> {
  await fs.mkdir(dir, { recursive: true });
  await own(dir, 0o700);
  const served: ServedFile[] = [];
  const keep = new Set<string>();
  for (const row of (await servedRows(now)).filter((r) => !scope.select || scope.select(r.names))) {
    const key = centralKey(row);
    if (!key) continue;
    const base = fileBase(row.names, row.fingerprint);
    const crt = path.join(dir, `${base}.crt`); const keyFile = path.join(dir, `${base}.key`);
    if ((await fs.readFile(crt, 'utf8').catch(() => null)) !== row.certPem) await fs.writeFile(crt, row.certPem, { mode: 0o644 });
    if ((await fs.readFile(keyFile, 'utf8').catch(() => null)) !== key) await fs.writeFile(keyFile, key, { mode: 0o600 });
    await own(crt, 0o644); await own(keyFile, 0o600);
    keep.add(`${base}.crt`); keep.add(`${base}.key`);
    served.push({ names: row.names, certFile: `${scope.mount}/${base}.crt`, keyFile: `${scope.mount}/${base}.key` });
  }
  const prune = async () => {
    for (const f of await fs.readdir(dir)) if (!keep.has(f) && /\.(crt|key)$/.test(f)) await fs.rm(path.join(dir, f), { force: true });
  };
  return { served, prune };
}

/** Back to TRAEFIK_ACME: no key copy lingers on disk (the database keeps every certificate). */
export async function clearCertFiles(dir: string = certsSubdir()): Promise<void> {
  for (const f of await fs.readdir(dir).catch(() => [] as string[])) if (/\.(crt|key)$/.test(f)) await fs.rm(path.join(dir, f), { force: true });
}
