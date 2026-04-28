import prisma from '../../config/database.js';
import { generateCertificate } from '../certificateService.js';
import {
  notifyCertificateExpiring,
  notifyCertificateRenewed,
  notifyCertificateRenewalFailed
} from '../notificationService.js';
import { getSettings } from '../appSettingsService.js';

/**
 * Source of truth: AppSettings.certRenewalDaysBefore (default 30).
 * The legacy env var CERT_RENEWAL_DAYS_BEFORE is no longer read.
 */
async function renewDaysBefore(): Promise<number> {
  const s = await getSettings();
  return s.certRenewalDaysBefore || 30;
}

interface RenewalResult {
  renewed: number;
  errors: Array<{ domain?: string; error: string }>;
}

interface ExpiringCertInfo {
  domainId: string;
  domainName: string;
  expiresAt: Date;
  daysRemaining: number;
  certificateType: string;
}

/**
 * Check certificates expiring soon and auto-renew
 */
export async function checkAndRenewCertificates(): Promise<RenewalResult> {
  const daysBefore = await renewDaysBefore();
  const renewalThreshold = new Date(Date.now() + daysBefore * 24 * 60 * 60 * 1000);

  try {
    // Find certificates expiring within threshold
    const expiringCerts = await prisma.localCertificate.findMany({
      where: {
        expiresAt: {
          lte: renewalThreshold
        }
      },
      include: {
        domain: {
          select: { id: true, name: true, certificateType: true }
        }
      }
    });

    if (expiringCerts.length === 0) {
      return { renewed: 0, errors: [] };
    }

    console.log(`[CertRenewal] Found ${expiringCerts.length} certificate(s) expiring within ${daysBefore} days`);

    const results: RenewalResult = {
      renewed: 0,
      errors: []
    };

    for (const cert of expiringCerts) {
      try {
        // Only renew mkcert certificates
        if (cert.domain.certificateType !== 'MKCERT') {
          // Notify about expiring non-mkcert certificates
          const daysUntilExpiry = Math.ceil((cert.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
          if (daysUntilExpiry <= 7) {
            await notifyCertificateExpiring(cert.domain.name, cert.expiresAt);
          }
          continue;
        }

        const daysUntilExpiry = Math.ceil((cert.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
        console.log(`[CertRenewal] Renewing certificate for ${cert.domain.name} (expires in ${daysUntilExpiry} days)`);

        await generateCertificate(cert.domainId);
        results.renewed++;

        console.log(`[CertRenewal] Successfully renewed certificate for ${cert.domain.name}`);

        // Send notification
        await notifyCertificateRenewed(cert.domain.name);
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error(`[CertRenewal] Failed to renew ${cert.domain.name}:`, errorMessage);
        results.errors.push({
          domain: cert.domain.name,
          error: errorMessage
        });

        // Send failure notification
        await notifyCertificateRenewalFailed(cert.domain.name, errorMessage);
      }
    }

    return results;
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error('[CertRenewal] Error checking certificates:', errorMessage);
    return { renewed: 0, errors: [{ error: errorMessage }] };
  }
}

/**
 * Get certificates expiring soon (for status/alerts)
 */
export async function getCertificatesExpiringSoon(days: number = 30): Promise<ExpiringCertInfo[]> {
  const threshold = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  const certs = await prisma.localCertificate.findMany({
    where: {
      expiresAt: {
        lte: threshold
      }
    },
    include: {
      domain: {
        select: { id: true, name: true, certificateType: true }
      }
    },
    orderBy: {
      expiresAt: 'asc'
    }
  });

  return certs.map(cert => ({
    domainId: cert.domainId,
    domainName: cert.domain.name,
    expiresAt: cert.expiresAt,
    daysRemaining: Math.ceil((cert.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
    certificateType: cert.domain.certificateType
  }));
}

