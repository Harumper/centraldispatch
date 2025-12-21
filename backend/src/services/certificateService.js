import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';

const execAsync = promisify(exec);

// Base directory for certificates
const CERTS_BASE_DIR = process.env.CERTS_DIR || '/app/certs';
const MKCERT_CA_DIR = process.env.MKCERT_CA_DIR || '/root/.local/share/mkcert';

/**
 * Check if mkcert is installed and initialized
 */
export async function checkMkcertStatus() {
  try {
    const { stdout } = await execAsync('mkcert -CAROOT');
    const caRoot = stdout.trim();

    // Check if CA root exists
    try {
      await fs.access(path.join(caRoot, 'rootCA.pem'));
      return { installed: true, initialized: true, caRoot };
    } catch {
      return { installed: true, initialized: false, caRoot };
    }
  } catch (error) {
    return { installed: false, initialized: false, error: error.message };
  }
}

/**
 * Initialize mkcert CA (creates root certificate)
 */
export async function initializeMkcert() {
  const status = await checkMkcertStatus();

  if (!status.installed) {
    throw new Error('mkcert is not installed');
  }

  if (status.initialized) {
    return { success: true, message: 'mkcert already initialized', caRoot: status.caRoot };
  }

  try {
    await execAsync('mkcert -install');
    return { success: true, message: 'mkcert initialized', caRoot: status.caRoot };
  } catch (error) {
    throw new Error(`Failed to initialize mkcert: ${error.message}`);
  }
}

/**
 * Generate a certificate for a domain using mkcert
 */
export async function generateCertificate(domainId, userId = null) {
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

  // Generate certificate (includes wildcard)
  try {
    await execAsync(
      `mkcert -cert-file "${certPath}" -key-file "${keyPath}" "${domainName}" "*.${domainName}"`,
      { timeout: 30000 }
    );
  } catch (error) {
    throw new Error(`Failed to generate certificate: ${error.message}`);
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
export async function getCertificateInfo(domainId) {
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
export async function deleteCertificate(domainId, userId = null) {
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
  } catch (error) {
    console.warn(`Could not delete cert directory: ${error.message}`);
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
 * Get the CA root certificate for client installation
 */
export async function getCaRootCertificate() {
  try {
    const { stdout } = await execAsync('mkcert -CAROOT');
    const caRoot = stdout.trim();
    const caPath = path.join(caRoot, 'rootCA.pem');

    const cert = await fs.readFile(caPath, 'utf-8');
    return {
      success: true,
      certificate: cert,
      filename: 'traefik-manager-ca.pem'
    };
  } catch (error) {
    throw new Error(`Failed to get CA root: ${error.message}`);
  }
}

/**
 * Check if a domain is suitable for mkcert (local/dev domain)
 */
export function isLocalDomain(domainName) {
  const localPatterns = [
    /\.local$/,
    /\.localhost$/,
    /\.test$/,
    /\.dev$/,
    /\.internal$/,
    /^localhost$/,
    /^(\d{1,3}\.){3}\d{1,3}$/ // IP addresses
  ];

  return localPatterns.some(pattern => pattern.test(domainName));
}

/**
 * List all generated certificates
 */
export async function listCertificates() {
  const certs = await prisma.localCertificate.findMany({
    include: {
      domain: { select: { id: true, name: true, certificateType: true } }
    },
    orderBy: { generatedAt: 'desc' }
  });

  // Check file existence for each
  const certsWithStatus = await Promise.all(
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
