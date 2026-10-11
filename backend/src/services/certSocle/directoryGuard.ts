// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot C1 — never issue Let's Encrypt STAGING certificates where production is
 * expected. CERTS_ACME_DIRECTORY defaults to staging (harmless on a bench), but on a production
 * deployment a forgotten variable would have the Master serve untrusted certificates once in files
 * mode. Production is expected when the Master itself issues from Let's Encrypt production
 * (AppSettings.acmeServer, its default) or when production certificates are already stored.
 * A private CA / test server URL (Pebble) is a deliberate choice: not refused.
 */
import prisma from '../../config/database.js';
import { acmeDirectory, LETSENCRYPT_PRODUCTION, LETSENCRYPT_STAGING } from './certDirectory.js';

/** Why issuing from the current directory is refused, or null when it is fine. */
export async function stagingWhereProductionExpected(): Promise<string | null> {
  if (acmeDirectory() !== LETSENCRYPT_STAGING) return null;
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { acmeServer: true } });
  const stored = await prisma.issuedCertificate.count({ where: { directory: LETSENCRYPT_PRODUCTION } });
  if ((settings?.acmeServer ?? LETSENCRYPT_PRODUCTION) !== LETSENCRYPT_PRODUCTION && stored === 0) return null;
  return 'CERTS_ACME_DIRECTORY is Let\'s Encrypt STAGING while this deployment issues from production (the Master\'s ACME server'
    + `${stored ? `, ${stored} production certificate(s) stored` : ''}) — set CERTS_ACME_DIRECTORY=production`;
}

/** Import: certificates of another directory than CERTS_ACME_DIRECTORY would never be served (and issue-missing would re-issue from the current one). */
export function importDirectoryMismatch(directories: string[]): string | null {
  const other = [...new Set(directories.filter((d) => d !== acmeDirectory()))];
  return other.length ? `the imported certificates belong to ${other.join(', ')} but CERTS_ACME_DIRECTORY is ${acmeDirectory()} — they would not be served; set CERTS_ACME_DIRECTORY to match` : null;
}
