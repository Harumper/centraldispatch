// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot 2 — the Master in files mode (masterTlsSource = CD_FILES), wired into the
 * config generation: the dynamic config transform (routers `tls: {}` + the ACME router) and the
 * tls.yml next to generated.yml. With TRAEFIK_ACME (the default) both are no-ops, and tls.yml and
 * the materialized key copies are removed — the Master issues through its own ACME as before.
 * Lot CM: only the cert-manager writes tls.yml and /certs; elsewhere a SYNC_TLS job is queued.
 */
import path from 'node:path';
import fs from 'node:fs/promises';
import yaml from 'js-yaml';
import prisma from '../../../config/database.js';
import { masterServesFiles, TLS_SOURCE_LABEL } from '../../traefik/acmeEmitter.js';
import { writeIfChanged } from '../../traefik/writeIfChanged.js';
import { CONFIG_BASE_PATH, findContainerByName } from '../../traefik/dockerClient.js';
import { applyFileTls, buildTlsFile } from './fileTls.js';
import { materializeCertFiles, clearCertFiles, MASTER_CERTS_DIR, type MaterializeScope } from './certFiles.js';
import { FULLY_AT_DISPATCHER_WHERE } from '../../traefik/dispatcherTls/termination.js';
import { engineLocal, CERT_MANAGER_PORT } from '../../certManager/role.js';
import { belongsTo, allDomainNames } from '../domainOwnership.js';
import { requestTlsSync } from '../../certManager/certJobs.js';

type Settings = { masterTlsSource?: string | null; acmeDelegationZone?: string | null } | null | undefined;
type InstanceLike = { role: string; entryPoints?: Array<{ name: string; routingMode: string; transport?: string | null }> | null };

/** Lot CM — next to traefik.yml (never mounted into Traefik): the mode the container was created in, readable without Docker. */
export const TLS_SOURCE_MARKER = 'tls-source';
export type TlsSourceInEffect = 'CD_FILES' | 'TRAEFIK_ACME' | 'ABSENT' | null;

/**
 * What the running Master serves from: its label (Docker reachable — the API), else the marker file
 * written at its creation (the cert-manager has no Docker access); 'ABSENT' = no container; null =
 * unknown (a container older than both) — then nothing is removed.
 */
export async function tlsSourceInEffect(containerName: string): Promise<TlsSourceInEffect> {
  const known = (v: unknown): TlsSourceInEffect => (v === 'CD_FILES' || v === 'TRAEFIK_ACME' ? v : null);
  let viaDocker: TlsSourceInEffect | undefined;
  try {
    const c = await findContainerByName(containerName);
    viaDocker = c ? known(c.Labels?.[TLS_SOURCE_LABEL]) : 'ABSENT';
  } catch { viaDocker = undefined; } // no Docker access
  if (viaDocker) return viaDocker;
  return known((await fs.readFile(path.join(CONFIG_BASE_PATH, containerName, TLS_SOURCE_MARKER), 'utf8').catch(() => '')).trim());
}

/**
 * Lot C1 — the TLS source IN EFFECT for a Master's dynamic config and tls.yml: files as soon as the
 * settings say so (switching in, the files are served at once), AND as long as the running container
 * was created in files mode (switching out: its static has no resolver until it is recreated — removing
 * tls.yml before that would serve the default certificate). The static config follows the settings.
 */
export async function inEffect(containerName: string, settings: Settings): Promise<Settings> {
  if (settings?.masterTlsSource === 'CD_FILES') return settings;
  return (await tlsSourceInEffect(containerName)) === 'CD_FILES' ? { ...(settings ?? {}), masterTlsSource: 'CD_FILES' } : settings;
}

/** The dynamic config of a Master in files mode; unchanged otherwise. */
export function withMasterFileTls<T extends object>(config: T, instance: InstanceLike, settings: Settings): T {
  if (!masterServesFiles(instance, settings)) return config;
  const eps = (instance.entryPoints ?? []).filter((e) => e.routingMode === 'HTTP' && e.transport !== 'UDP').map((e) => e.name);
  return applyFileTls(config as never, eps.length ? eps : ['web'], CERT_MANAGER_PORT) as T;
}

/**
 * Lot 5: a certificate whose names all belong to Dispatcher-terminated CENTRAL domains is that
 * Dispatcher's — never on the Master. Lot C2: "belong" = the most specific CD domain: `api.x` (the
 * Master's) under `x` (a Dispatcher's) stays the Master's.
 */
async function masterScope(): Promise<MaterializeScope> {
  const theirs = (await prisma.domain.findMany({ where: { ...FULLY_AT_DISPATCHER_WHERE, dispatcherCustody: 'CENTRAL' }, select: { name: true } })).map((d) => d.name.toLowerCase()); // lot C2: kept on the Master while a handover is pending
  const all = await allDomainNames();
  const dispatcherOnly = (names: string[]) => names.length > 0 && names.every((n) => belongsTo(n, theirs, all));
  return { mount: MASTER_CERTS_DIR, select: (names) => !dispatcherOnly(names) };
}

const unknownWarned = new Set<string>();

/** tls.yml in a Master's dynamic directory — written BEFORE generated.yml by the caller. */
export async function syncMasterTlsFile(dynDir: string, configured: Settings): Promise<void> {
  const file = path.join(dynDir, 'tls.yml');
  const source = configured?.masterTlsSource === 'CD_FILES' ? 'CD_FILES' : await tlsSourceInEffect(path.basename(path.dirname(dynDir))); // lot C1: kept until the Master is recreated
  if (source === null) { // a container older than its label and marker: never touched blindly (warned once)
    if (!unknownWarned.has(file)) console.warn(`[Certs] ${file}: TLS source in effect unknown (container predates its label) — left as is until the Master is recreated`);
    unknownWarned.add(file); return;
  }
  if (source !== 'CD_FILES') { await fs.rm(file, { force: true }); await clearCertFiles(); return; }
  const { served, prune } = await materializeCertFiles(undefined, undefined, await masterScope());
  await writeIfChanged(file, yaml.dump(buildTlsFile(served, configured?.acmeDelegationZone ?? null)));
  await prune();
}

/** The config generation's step: in-process with a local engine, else a SYNC_TLS job for the cert-manager (lot CM). */
export async function syncOrRequestMasterTls(dynDir: string, configured: Settings): Promise<void> {
  if (engineLocal()) return syncMasterTlsFile(dynDir, configured);
  await requestTlsSync().catch((e) => console.error('[Certs] SYNC_TLS not queued:', (e as Error).message));
}

/** Every Master's tls.yml and /certs follow the database and the mode in effect (the cert-manager's SYNC_TLS and reconcile). */
export async function syncAllMasterTls(): Promise<number> {
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true, acmeDelegationZone: true } });
  return syncDeployedMasters(settings);
}

/**
 * Lot C4 — every DEPLOYED Master (its dynamic directory exists): a Master row not deployed yet has
 * nothing to serve, and its missing directory must not stop the others (it threw ENOENT and the loop ended).
 */
async function syncDeployedMasters(settings: Settings): Promise<number> {
  const masters = await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, select: { containerName: true } });
  let n = 0;
  for (const m of masters) {
    const dyn = path.join(CONFIG_BASE_PATH, m.containerName, 'dynamic');
    if (!(await fs.stat(dyn).then((st) => st.isDirectory(), () => false))) continue;
    await syncMasterTlsFile(dyn, settings);
    n++;
  }
  return n;
}

/** After a certificate is stored (issuance, renewal, import): every Master's tls.yml follows (files mode only). */
export async function refreshMasterTls(): Promise<number> {
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true, acmeDelegationZone: true } });
  if (settings?.masterTlsSource !== 'CD_FILES') return 0;
  if (!engineLocal()) { await requestTlsSync(); return 0; } // lot CM: the cert-manager writes /certs
  return syncDeployedMasters(settings);
}
