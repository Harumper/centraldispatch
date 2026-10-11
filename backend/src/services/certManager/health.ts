// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the cert-manager's health: what it manages (CENTRAL certificates of its directory), what
 * each Master actually serves (its tls.yml on disk), the next expiry, what is failing, the queue.
 * Written to CertManagerState with every heartbeat (the API reads it: UI, certsMaster status) and
 * served on GET /health (a canvas node later). Names and dates only — never a key.
 */
import path from 'node:path';
import fs from 'node:fs/promises';
import yaml from 'js-yaml';
import prisma from '../../config/database.js';
import { acmeDirectory, issuerEnabled } from '../certSocle/certDirectory.js';
import { renewalHealth } from '../certSocle/certRenewal.js';
import { CONFIG_BASE_PATH } from '../traefik/dockerClient.js';
import { CERT_RENEWAL_CRON, CERT_MISSING_CRON } from '../scheduler/certRenewalTask.js';

type TlsFile = { tls?: { certificates?: Array<{ certFile?: string }> } };

/** The certificate files a Master's tls.yml points at (file names only), or null without tls.yml. */
async function servedBy(containerName: string): Promise<string[] | null> {
  const raw = await fs.readFile(path.join(CONFIG_BASE_PATH, containerName, 'dynamic', 'tls.yml'), 'utf8').catch(() => null);
  if (raw === null) return null;
  return ((yaml.load(raw) as TlsFile | null)?.tls?.certificates ?? []).map((c) => path.basename(String(c.certFile ?? '')));
}

export async function certHealth(now: Date = new Date()) {
  const directory = acmeDirectory();
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } });
  const rows = await prisma.issuedCertificate.findMany({ where: { directory, custody: 'CENTRAL' }, select: { nameKey: true, notAfter: true }, orderBy: { notAfter: 'asc' } });
  const valid = rows.filter((r) => r.notAfter > now);
  const masters = await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, select: { containerName: true } });
  const served = Object.fromEntries(await Promise.all(masters.map(async (m) => [m.containerName, await servedBy(m.containerName)] as const)));
  return {
    issuer: issuerEnabled(), directory, masterTlsSource: settings?.masterTlsSource ?? 'TRAEFIK_ACME',
    managed: rows.length, valid: valid.length, expired: rows.length - valid.length,
    nextExpiry: valid[0] ? { names: valid[0].nameKey, notAfter: valid[0].notAfter } : null,
    schedule: issuerEnabled() ? { renewal: CERT_RENEWAL_CRON, missing: CERT_MISSING_CRON } : null,
    failing: await renewalHealth(directory),
    servedByMaster: served,
    pendingJobs: await prisma.certJob.count({ where: { status: { in: ['PENDING', 'RUNNING'] } } }),
    lastFailedJob: await prisma.certJob.findFirst({ where: { status: 'FAILED' }, orderBy: { finishedAt: 'desc' }, select: { kind: true, error: true, finishedAt: true } }),
  };
}
export type CertHealth = Awaited<ReturnType<typeof certHealth>>;
