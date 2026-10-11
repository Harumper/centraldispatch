// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5 — the certificate directory of a Dispatcher terminating TLS: <CERTS_DIR>/dispatchers/<name>
 * on the API side = /certs inside THAT Dispatcher only (C4-like: it never sees the Master's
 * directory nor another Dispatcher's). In CENTRAL custody, CD materializes there the certificates
 * (and keys) covering the Dispatcher's CENTRAL domains — nothing else. It also holds the optional
 * private-CA bundle of the ACME server (`CERTS_ACME_CA_FILE`, e.g. Pebble on a test bench) so the
 * Dispatcher's own ACME client trusts it. Renewed certificates get new file names (fingerprint),
 * so the Dispatcher's dynamic.yml changes and Traefik reloads them.
 */
import path from 'node:path';
import fs from 'node:fs/promises';
import { CA_FILE, DISPATCHER_CERTS_MOUNT, dispatcherCertsDir } from './dispatcherPaths.js';
import { materializeCertFiles, servedFiles, clearCertFiles, type MaterializeScope } from '../../certSocle/master/certFiles.js';
import { terminatingDomains, type TerminationDomain } from './termination.js';
import { belongsTo, allDomainNames } from '../../certSocle/domainOwnership.js';
import type { ServedFile } from '../../certSocle/master/fileTls.js';


type Domain = TerminationDomain & { name: string };
export interface CertsInstance {
  role: string; parentId?: string | null; containerName: string; wafEnabled?: boolean | null;
  domains?: Domain[] | null;
}

/** CENTRAL domains terminated by this Dispatcher. */
export const centralDomains = (instance: CertsInstance): Domain[] =>
  terminatingDomains(instance).filter((d) => d.dispatcherCustody === 'CENTRAL');

/**
 * Which certificates this Dispatcher gets: those whose names ALL belong to its CENTRAL domains — a
 * certificate also naming another domain carries a key valid there, it is never handed over. Lot C2:
 * "belong" = the most specific CD domain (`all`): `api.x`, another domain, is never `x`'s.
 */
export function dispatcherScope(instance: CertsInstance, all: string[] = []): MaterializeScope {
  const own = centralDomains(instance).map((d) => d.name.toLowerCase());
  return { mount: DISPATCHER_CERTS_MOUNT, select: (names) => names.length > 0 && names.every((n) => belongsTo(n, own, all)) };
}

/** The tls.certificates of the Dispatcher's dynamic config (read only — the generation path). */
export async function dispatcherServedFiles(instance: CertsInstance): Promise<ServedFile[]> {
  return centralDomains(instance).length ? servedFiles(dispatcherScope(instance, await allDomainNames())) : [];
}

/**
 * Write the Dispatcher's directory BEFORE its dynamic.yml; returns `prune`, to call AFTER it.
 * Without a CENTRAL domain no key copy lingers there.
 */
export async function syncDispatcherCertFiles(instance: CertsInstance): Promise<() => Promise<void>> {
  const dir = dispatcherCertsDir(instance.containerName);
  if (!terminatingDomains(instance).length) { await fs.rm(dir, { recursive: true, force: true }); return async () => {}; } // back to the Master: nothing lingers
  await fs.mkdir(dir, { recursive: true });
  const ca = process.env.CERTS_ACME_CA_FILE;
  if (ca) await fs.copyFile(ca, path.join(dir, CA_FILE)).then(() => fs.chmod(path.join(dir, CA_FILE), 0o644)).catch((e) => console.warn(`[DispatcherTls] CA bundle not copied: ${(e as Error).message}`));
  if (!centralDomains(instance).length) { await clearCertFiles(dir); return async () => {}; }
  const { prune } = await materializeCertFiles(dir, new Date(), dispatcherScope(instance, await allDomainNames()));
  return prune;
}
