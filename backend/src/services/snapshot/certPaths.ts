/**
 * Certificate file locations for snapshots — derived from the DOMAIN NAME only.
 *
 * The archive's own certPath/keyPath are never trusted (a crafted snapshot
 * could point anywhere and the restorer would mkdir -p + write as root). The
 * API stores certs under CERTS_DIR (/app/certs) while the DB row and Traefik
 * use the container-side prefix /certs — same convention as certificateService
 * and normalizeCertPath in dynamicConfigGenerator.
 */
import path from 'path';
import { DomainName } from '../../schemas/common.js';
import { normalizeCertPath } from '../traefik/dynamicConfigGenerator.js';

export interface CertFiles {
  /** Where the API reads/writes the PEM (inside CERTS_DIR). */
  certStorage: string;
  keyStorage: string;
  /** What the LocalCertificate row stores (Traefik container path). */
  certCanonical: string;
  keyCanonical: string;
}

export function certsBaseDir(): string {
  return process.env.CERTS_DIR || '/app/certs';
}

/**
 * Null when the domain name cannot safely name a directory: fails the FQDN
 * regex (which already excludes `/`, `..`, whitespace), or resolves outside
 * CERTS_DIR (defense in depth — checked on the resolved path).
 */
export function certFilesForDomain(domainName: unknown): CertFiles | null {
  if (typeof domainName !== 'string' || !DomainName.safeParse(domainName).success) return null;
  if (domainName.includes('/') || domainName.includes('\\') || domainName.includes('..') || path.isAbsolute(domainName)) return null;
  const base = path.resolve(certsBaseDir());
  const dir = path.resolve(base, domainName);
  if (!dir.startsWith(base + path.sep)) return null;
  const certStorage = path.join(dir, 'cert.pem');
  const keyStorage = path.join(dir, 'key.pem');
  return {
    certStorage,
    keyStorage,
    certCanonical: normalizeCertPath(certStorage) as string,
    keyCanonical: normalizeCertPath(keyStorage) as string,
  };
}
