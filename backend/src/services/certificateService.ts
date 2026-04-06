import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import {
  checkMkcertStatus,
  initializeMkcert,
  getCaRootCertificate,
  isLocalDomain
} from './certificate/certUtils.js';

const execFileAsync = promisify(execFile);
const VALID_DOMAIN_REGEX = /^[a-zA-Z0-9.\-]+$/;

// Base directory for certificates
const CERTS_BASE_DIR: string = process.env.CERTS_DIR || '/app/certs';

import type { LocalCertificate } from '@prisma/client';

interface GenerateCertificateResult {
  success: boolean;
  certificate: LocalCertificate;
  message: string;
}

interface CertificateInfoResult {
  exists: boolean;
  filesExist?: boolean;
  certificateType: string;
  certificate?: LocalCertificate;
}

interface DeleteCertificateResult {
  success: boolean;
  message: string;
}

interface CertWithStatus extends LocalCertificate {
  filesExist: boolean;
  domain: { id: string; name: string; certificateType: string };
}

/**
 * Generate a certificate for a domain using mkcert
 */
export async function generateCertificate(domainId: string, userId: string | null = null): Promise<GenerateCertificateResult> {
  // Get domain from database
  const domain = await prisma.domain.findUnique({
    where: { id: domainId },
    include: { localCertificate: true }
  });

  if (!domain) {
    throw new Error('Domain not found');
  }

  const domainName = domain.name;
  const certDir = path.join(CERTS_BASE_DIR, domainName);
  const certPath = path.join(certDir, 'cert.pem');
  const keyPath = path.join(certDir, 'key.pem');

  // Create directory
  await fs.mkdir(certDir, { recursive: true });

  // Validate domain name to prevent command injection
  if (!VALID_DOMAIN_REGEX.test(domainName)) {
    throw new Error(`Invalid domain name: ${domainName}`);
  }

  // Verify mkcert is installed before attempting to generate
  try {
    await execFileAsync('which', ['mkcert']);
  } catch {
    throw new Error('mkcert is not installed. Install it with: apt install mkcert');
  }

  // Generate certificate (includes wildcard)
  try {
    await execFileAsync('mkcert', [
      '-cert-file', certPath,
      '-key-file', keyPath,
      domainName,
      `*.${domainName}`
    ], { timeout: 30000 });
  } catch (error: unknown) {
    throw new Error(`Failed to generate certificate: ${error instanceof Error ? error.message : String(error)}`);
  }

  // Verify files were created
  await fs.access(certPath);
  await fs.access(keyPath);

  // Certificate validity (mkcert creates certs valid for ~825 days)
  const expiresAt = new Date(Date.now() + 825 * 24 * 60 * 60 * 1000);

  // Update or create database record
  let localCert;
  if (domain.localCertificate) {
    localCert = await prisma.localCertificate.update({
      where: { domainId },
      data: {
        certPath: `/certs/${domainName}/cert.pem`,
        keyPath: `/certs/${domainName}/key.pem`,
        expiresAt,
        generatedAt: new Date()
      }
    });
  } else {
    localCert = await prisma.localCertificate.create({
      data: {
        domainId,
        certPath: `/certs/${domainName}/cert.pem`,
        keyPath: `/certs/${domainName}/key.pem`,
        expiresAt,
        generatedAt: new Date()
      }
    });
  }

  // Update domain certificate type
  await prisma.domain.update({
    where: { id: domainId },
    data: { certificateType: 'MKCERT' }
  });

  // Audit log
  await logAudit({
    action: AuditAction.CREATE,
    category: AuditCategory.DOMAIN,
    resourceType: 'LocalCertificate',
    resourceId: localCert.id,
    resourceName: domainName,
    newState: { certPath: localCert.certPath, expiresAt },
    userId
  });

  console.log(`Generated mkcert certificate for ${domainName}`);

  return {
    success: true,
    certificate: localCert,
    message: `Certificate generated for ${domainName}`
  };
}

/**
 * Get certificate info for a domain
 */
export async function getCertificateInfo(domainId: string): Promise<CertificateInfoResult> {
  const domain = await prisma.domain.findUnique({
    where: { id: domainId },
    include: { localCertificate: true }
  });

  if (!domain) {
    throw new Error('Domain not found');
  }

  if (!domain.localCertificate) {
    return {
      exists: false,
      certificateType: domain.certificateType
    };
  }

  // Check if cert files exist on disk
  let filesExist = false;
  try {
    const certPath = path.join(CERTS_BASE_DIR, domain.name, 'cert.pem');
    await fs.access(certPath);
    filesExist = true;
  } catch {
    filesExist = false;
  }

  return {
    exists: true,
    filesExist,
    certificateType: domain.certificateType,
    certificate: domain.localCertificate
  };
}

/**
 * Delete certificate for a domain
 */
export async function deleteCertificate(domainId: string, userId: string | null = null): Promise<DeleteCertificateResult> {
  const domain = await prisma.domain.findUnique({
    where: { id: domainId },
    include: { localCertificate: true }
  });

  if (!domain) {
    throw new Error('Domain not found');
  }

  if (!domain.localCertificate) {
    throw new Error('No certificate found for this domain');
  }

  // Delete files
  const certDir = path.join(CERTS_BASE_DIR, domain.name);
  try {
    await fs.rm(certDir, { recursive: true, force: true });
  } catch (error: unknown) {
    console.warn(`Could not delete cert directory: ${error instanceof Error ? error.message : String(error)}`);
  }

  // Delete database record
  await prisma.localCertificate.delete({
    where: { domainId }
  });

  // Update domain to use Let's Encrypt by default
  await prisma.domain.update({
    where: { id: domainId },
    data: { certificateType: 'LETSENCRYPT' }
  });

  // Audit log
  await logAudit({
    action: AuditAction.DELETE,
    category: AuditCategory.DOMAIN,
    resourceType: 'LocalCertificate',
    resourceId: domain.localCertificate.id,
    resourceName: domain.name,
    previousState: { certPath: domain.localCertificate.certPath },
    userId
  });

  console.log(`Deleted certificate for ${domain.name}`);

  return { success: true, message: `Certificate deleted for ${domain.name}` };
}

/**
 * List all generated certificates
 */
export async function listCertificates(): Promise<CertWithStatus[]> {
  const certs = await prisma.localCertificate.findMany({
    include: {
      domain: { select: { id: true, name: true, certificateType: true } }
    },
    orderBy: { generatedAt: 'desc' }
  });

  // Check file existence for each
  const certsWithStatus: CertWithStatus[] = await Promise.all(
    certs.map(async (cert) => {
      let filesExist = false;
      try {
        const certPath = path.join(CERTS_BASE_DIR, cert.domain.name, 'cert.pem');
        await fs.access(certPath);
        filesExist = true;
      } catch {
        filesExist = false;
      }

      return {
        ...cert,
        filesExist
      };
    })
  );

  return certsWithStatus;
}

// Re-export utility functions for backward compatibility
export { checkMkcertStatus, initializeMkcert, getCaRootCertificate, isLocalDomain };

export default {
  checkMkcertStatus,
  initializeMkcert,
  generateCertificate,
  getCertificateInfo,
  deleteCertificate,
  getCaRootCertificate,
  isLocalDomain,
  listCertificates
};
