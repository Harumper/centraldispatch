// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — API start-up: the cd-certs container (ensureCertManager: never destructive), then for each
 * deployed Master the TLS-source marker the cert-manager reads without Docker (backfilled from the
 * container label of a Master created before the marker existed) and its ACME channel (files mode).
 * Never throws.
 */
import path from 'node:path';
import fs from 'node:fs/promises';
import prisma from '../../config/database.js';
import { CONFIG_BASE_PATH, findContainerByName } from '../traefik/dockerClient.js';
import { TLS_SOURCE_LABEL } from '../traefik/acmeEmitter.js';
import { TLS_SOURCE_MARKER } from '../certSocle/master/masterTls.js';
import { ensureAcmeChannelIfFiles } from '../certSocle/master/acmeChannel.js';
import { ensureCertManager, type EnsureResult } from './certManagerContainer.js';

/** Write the marker of the mode a Master's container was created in (containerCreator, and this backfill). */
export async function writeTlsSourceMarker(containerName: string, source: string): Promise<void> {
  await fs.writeFile(path.join(CONFIG_BASE_PATH, containerName, TLS_SOURCE_MARKER), `${source}\n`);
}

export async function bootstrapCertManager(): Promise<EnsureResult> {
  const result = await ensureCertManager();
  try {
    for (const m of await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, select: { containerName: true } })) {
      const c = await findContainerByName(m.containerName).catch(() => null);
      const label = c?.Labels?.[TLS_SOURCE_LABEL];
      if (label) await writeTlsSourceMarker(m.containerName, label).catch((e) => console.warn(`[CertManager] marker of ${m.containerName} not written:`, (e as Error).message));
      if (c) await ensureAcmeChannelIfFiles(m);
    }
  } catch (e) {
    console.error('[CertManager] Master markers / channels not ensured:', (e as Error).message);
  }
  return result;
}
