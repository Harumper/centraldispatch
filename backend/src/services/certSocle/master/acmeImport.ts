// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot 2 — import the Master's acme.json files (acme.json, acme-http.json,
 * acme-<provider>.json) WITHOUT re-issuing anything: every still-valid certificate is stored as
 * is (CENTRAL, key encrypted), under the ACME directory its account belongs to. A row already
 * holding a newer (or the same) certificate is kept. Dry run by default; `apply` writes the rows
 * and refreshes the Master's files. The report lists the certificates already inside Traefik's
 * 30-day renewal window: switch soon after importing them, or Traefik and CD renew in parallel.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { X509Certificate } from 'node:crypto';
import prisma from '../../../config/database.js';
import { CONFIG_BASE_PATH } from '../../traefik/dockerClient.js';
import { acmeDirectory, LETSENCRYPT_PRODUCTION, LETSENCRYPT_STAGING } from '../certDirectory.js';
import { importDirectoryMismatch } from '../directoryGuard.js';
import { normalizeNames, nameKeyOf } from '../certNames.js';
import { leafFacts, saveIssued, type Challenge } from '../certStore.js';
import { refreshMasterTls } from './masterTls.js';

interface AcmeCert { domain?: { main?: string; sans?: string[] | null }; certificate?: string; key?: string }
type AcmeJson = Record<string, { Account?: { Registration?: { uri?: string } | null } | null; Certificates?: AcmeCert[] | null }>;
export interface Candidate { file: string; resolver: string; names: string[]; directory: string; challenge: Challenge; certificate: string; privateKey: string; notAfter: Date }
export interface ImportReport { files: string[]; imported: Array<{ names: string[]; notAfter: Date; resolver: string }>; skipped: Array<{ what: string; reason: string }>; inRenewalWindow: string[]; applied: boolean; directoryMismatch?: string }

/** The directory an account URI belongs to; null for an unknown CA. */
export function directoryForAccount(uri: string | undefined, current: string, configured: string | null): string | null {
  if (!uri) return configured || current;
  const origin = new URL(uri).origin;
  if (origin === new URL(LETSENCRYPT_PRODUCTION).origin) return LETSENCRYPT_PRODUCTION;
  if (origin === new URL(LETSENCRYPT_STAGING).origin) return LETSENCRYPT_STAGING;
  for (const d of [current, configured]) if (d && new URL(d).origin === origin) return d;
  return null;
}

const sanNames = (pem: string) => (new X509Certificate(pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)![0]).subjectAltName ?? '')
  .split(',').map((s) => s.trim()).filter((s) => s.startsWith('DNS:')).map((s) => s.slice(4));

/** Pure: the importable certificates of one acme.json, and why the others are not. */
export function parseAcmeJson(file: string, raw: string, o: { current: string; configured: string | null; challengeType: string | null; now: Date }): { candidates: Candidate[]; skipped: ImportReport['skipped'] } {
  const candidates: Candidate[] = []; const skipped: ImportReport['skipped'] = [];
  const doc = JSON.parse(raw) as AcmeJson;
  for (const [resolver, section] of Object.entries(doc)) {
    const directory = directoryForAccount(section.Account?.Registration?.uri ?? undefined, o.current, o.configured);
    for (const c of section.Certificates ?? []) {
      const what = `${path.basename(file)}/${resolver}/${c.domain?.main ?? '?'}`;
      try {
        if (!directory) { skipped.push({ what, reason: `unknown ACME CA (${section.Account?.Registration?.uri})` }); continue; }
        const certificate = Buffer.from(c.certificate ?? '', 'base64').toString('utf8');
        const privateKey = Buffer.from(c.key ?? '', 'base64').toString('utf8');
        if (!certificate.includes('BEGIN CERTIFICATE') || !privateKey.includes('PRIVATE KEY')) { skipped.push({ what, reason: 'no certificate / key' }); continue; }
        const names = normalizeNames(sanNames(certificate));
        const { notAfter } = leafFacts(certificate);
        if (notAfter <= o.now) { skipped.push({ what, reason: `expired ${notAfter.toISOString()}` }); continue; }
        const challenge: Challenge = names.some((n) => n.startsWith('*.')) || resolver.startsWith('letsencrypt-dns-') || (resolver === 'letsencrypt' && o.challengeType === 'DNS') ? 'DNS01' : 'HTTP01';
        candidates.push({ file, resolver, names, directory, challenge, certificate, privateKey, notAfter });
      } catch (error) { skipped.push({ what, reason: (error as Error).message }); }
    }
  }
  return { candidates, skipped };
}

/** Every acme*.json of every Master (the API sees their letsencrypt directories). */
export async function masterAcmeFiles(): Promise<string[]> {
  const masters = await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, select: { containerName: true } });
  const out: string[] = [];
  for (const m of masters) {
    const dir = path.join(CONFIG_BASE_PATH, m.containerName, 'letsencrypt');
    for (const f of await fs.readdir(dir).catch(() => [] as string[])) if (/^acme.*\.json$/.test(f)) out.push(path.join(dir, f));
  }
  return out;
}

export async function importAcmeFiles(files: string[], opts: { apply?: boolean; now?: Date } = {}): Promise<ImportReport> {
  const now = opts.now ?? new Date();
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { acmeServer: true, acmeChallengeType: true } });
  const report: ImportReport = { files, imported: [], skipped: [], inRenewalWindow: [], applied: !!opts.apply };
  const parsed: Candidate[] = [];
  for (const file of files) {
    const { candidates, skipped } = parseAcmeJson(file, await fs.readFile(file, 'utf8'), { current: acmeDirectory(), configured: settings?.acmeServer ?? null, challengeType: settings?.acmeChallengeType ?? null, now });
    report.skipped.push(...skipped);
    parsed.push(...candidates);
  }
  // lot C1: certificates of another ACME directory would not be served — refuse to apply, say it in a dry run
  const mismatch = importDirectoryMismatch(parsed.map((c) => c.directory));
  if (mismatch) {
    if (opts.apply) throw new Error(`import refused: ${mismatch}`);
    report.directoryMismatch = mismatch;
  }
  for (const c of parsed) {
    const existing = await prisma.issuedCertificate.findUnique({ where: { nameKey_directory_owner: { nameKey: nameKeyOf(c.names), directory: c.directory, owner: '' } }, select: { notAfter: true } });
    if (existing && existing.notAfter >= c.notAfter) { report.skipped.push({ what: c.names.join(','), reason: 'a newer or identical certificate is already stored' }); continue; }
    if (opts.apply) await saveIssued({ names: c.names, directory: c.directory, challenge: c.challenge, custody: 'CENTRAL', certificate: c.certificate, privateKey: c.privateKey });
    report.imported.push({ names: c.names, notAfter: c.notAfter, resolver: c.resolver });
    if (c.notAfter.getTime() - now.getTime() < 30 * 86_400_000) report.inRenewalWindow.push(c.names.join(','));
  }
  if (opts.apply && report.imported.length) await refreshMasterTls();
  return report;
}
