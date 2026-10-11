// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot 2 — the Master in files mode (masterTlsSource = CD_FILES), wired into the
 * config generation: the dynamic config transform (routers `tls: {}` + the ACME router) and the
 * tls.yml next to generated.yml. With TRAEFIK_ACME (the default) both are no-ops, and tls.yml and
 * the materialized key copies are removed — the Master issues through its own ACME as before.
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
import { CENTRAL_DISPATCHER_WHERE } from '../../traefik/dispatcherTls/termination.js';

type Settings = { masterTlsSource?: string | null; acmeDelegationZone?: string | null } | null | undefined;
type InstanceLike = { role: string; entryPoints?: Array<{ name: string; routingMode: string; transport?: string | null }> | null };

const apiPort = () => Number(process.env.INTERNAL_PORT || 3000);

/**
 * Lot C1 — the TLS source IN EFFECT for a Master's dynamic config and tls.yml: files as soon as the
 * settings say so (switching in, the files are served at once), AND as long as the running container
 * was created in files mode (switching out: its static has no resolver until it is recreated — removing
 * tls.yml before that would serve the default certificate). The static config follows the settings.
 */
export async function inEffect(containerName: string, settings: Settings): Promise<Settings> {
  if (settings?.masterTlsSource === 'CD_FILES') return settings;
  const running = await findContainerByName(containerName).catch(() => null);
  return running?.Labels?.[TLS_SOURCE_LABEL] === 'CD_FILES' ? { ...(settings ?? {}), masterTlsSource: 'CD_FILES' } : settings;
}

/** The dynamic config of a Master in files mode; unchanged otherwise. */
export function withMasterFileTls<T extends object>(config: T, instance: InstanceLike, settings: Settings): T {
  if (!masterServesFiles(instance, settings)) return config;
  const eps = (instance.entryPoints ?? []).filter((e) => e.routingMode === 'HTTP' && e.transport !== 'UDP').map((e) => e.name);
  return applyFileTls(config as never, eps.length ? eps : ['web'], apiPort()) as T;
}

/** Lot 5: a certificate whose names all belong to Dispatcher-terminated CENTRAL domains is that Dispatcher's — never on the Master. */
async function masterScope(): Promise<MaterializeScope> {
  const theirs = (await prisma.domain.findMany({ where: CENTRAL_DISPATCHER_WHERE, select: { name: true } })).map((d) => d.name.toLowerCase());
  const dispatcherOnly = (names: string[]) => names.length > 0 && names.every((n) => theirs.some((d) => n === d || n.endsWith(`.${d}`)));
  return { mount: MASTER_CERTS_DIR, select: (names) => !dispatcherOnly(names) };
}

/** tls.yml in a Master's dynamic directory — written BEFORE generated.yml by the caller. */
export async function syncMasterTlsFile(dynDir: string, configured: Settings): Promise<void> {
  const file = path.join(dynDir, 'tls.yml');
  const settings = await inEffect(path.basename(path.dirname(dynDir)), configured); // lot C1: kept until the Master is recreated
  if (settings?.masterTlsSource !== 'CD_FILES') { await fs.rm(file, { force: true }); await clearCertFiles(); return; }
  const { served, prune } = await materializeCertFiles(undefined, undefined, await masterScope());
  await writeIfChanged(file, yaml.dump(buildTlsFile(served, settings.acmeDelegationZone ?? null)));
  await prune();
}

/** After a certificate is stored (issuance, renewal, import): every Master's tls.yml follows (files mode only). */
export async function refreshMasterTls(): Promise<number> {
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true, acmeDelegationZone: true } });
  if (settings?.masterTlsSource !== 'CD_FILES') return 0;
  const masters = await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, select: { containerName: true } });
  for (const m of masters) await syncMasterTlsFile(path.join(CONFIG_BASE_PATH, m.containerName, 'dynamic'), settings);
  return masters.length;
}
