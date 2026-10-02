// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Event Notifiers
// Convenience functions for common notification events
// ===========================================

import type { NotifyResult } from './types.js';
import { notify } from './channelDispatcher.js';

async function notifyContainerUpdateAvailable(
  instanceName: string,
  currentImage: string,
  newDigest: string | null
): Promise<NotifyResult> {
  return notify(
    'CONTAINER_UPDATE_AVAILABLE',
    `🔄 Update Available: ${instanceName}`,
    `A new image is available for container "${instanceName}".\n\nImage: ${currentImage}\nNew digest: ${newDigest?.substring(0, 20)}...`
  );
}

async function notifyContainerUpdated(
  instanceName: string,
  success: boolean,
  error: string | null = null
): Promise<NotifyResult> {
  if (success) {
    return notify(
      'CONTAINER_UPDATED',
      `✅ Container Updated: ${instanceName}`,
      `Container "${instanceName}" has been successfully updated to the latest image.`
    );
  } else {
    return notify(
      'CONTAINER_UPDATE_FAILED',
      `❌ Update Failed: ${instanceName}`,
      `Failed to update container "${instanceName}".\n\nError: ${error}`
    );
  }
}

async function notifyContainerStopped(instanceName: string): Promise<NotifyResult> {
  return notify(
    'CONTAINER_STOPPED',
    `⚠️ Container Stopped: ${instanceName}`,
    `Container "${instanceName}" has stopped unexpectedly.`
  );
}

async function notifyContainerStarted(instanceName: string): Promise<NotifyResult> {
  return notify(
    'CONTAINER_STARTED',
    `▶️ Container Started: ${instanceName}`,
    `Container "${instanceName}" has been started.`
  );
}

/** Canvas Lot 4: the sweep saw Traefik's self-signed default certificate on a domain — no certificate was obtained. */
async function notifyCertificateDefaultServed(domainName: string, hostname: string): Promise<NotifyResult> {
  return notify(
    'CERTIFICATE_DEFAULT_SERVED',
    `🔴 No certificate: ${domainName}`,
    `${hostname} is served with Traefik's DEFAULT self-signed certificate: no Let's Encrypt certificate was obtained for "${domainName}".\n\n` +
    `Check the domain's Certificate tab (ACME logs) — usual causes: no route, HTTP-01 port 80 unreachable, DNS-01 delegation missing, rate limit.`
  );
}

async function notifyCertificateExpiring(domainName: string, expiresAt: Date): Promise<NotifyResult> {
  const daysLeft = Math.ceil((new Date(expiresAt).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
  return notify(
    'CERTIFICATE_EXPIRING',
    `⚠️ Certificate Expiring: ${domainName}`,
    `The SSL certificate for "${domainName}" will expire in ${daysLeft} days.\n\nExpires: ${expiresAt.toISOString()}`
  );
}

async function notifyCertificateRenewed(domainName: string): Promise<NotifyResult> {
  return notify(
    'CERTIFICATE_RENEWED',
    `✅ Certificate Renewed: ${domainName}`,
    `The SSL certificate for "${domainName}" has been successfully renewed.`
  );
}

async function notifyCertificateRenewalFailed(domainName: string, error: string): Promise<NotifyResult> {
  return notify(
    'CERTIFICATE_RENEWAL_FAILED',
    `❌ Certificate Renewal Failed: ${domainName}`,
    `Failed to renew the SSL certificate for "${domainName}".\n\nError: ${error}`
  );
}

async function notifyBackupCompleted(backupPath: string): Promise<NotifyResult> {
  return notify(
    'BACKUP_COMPLETED',
    `✅ Backup Completed`,
    `A backup has been successfully created.\n\nPath: ${backupPath}`
  );
}

async function notifyBackupFailed(error: string): Promise<NotifyResult> {
  return notify(
    'BACKUP_FAILED',
    `❌ Backup Failed`,
    `Failed to create a backup.\n\nError: ${error}`
  );
}

async function notifyServiceUnhealthy(serviceName: string, error: string): Promise<NotifyResult> {
  return notify(
    'SERVICE_UNHEALTHY',
    `🔴 Service Unhealthy: ${serviceName}`,
    `Service "${serviceName}" is reporting as unhealthy.\n\nDetails: ${error}`
  );
}

async function notifyServiceRecovered(serviceName: string): Promise<NotifyResult> {
  return notify(
    'SERVICE_RECOVERED',
    `🟢 Service Recovered: ${serviceName}`,
    `Service "${serviceName}" has recovered and is now healthy.`
  );
}

async function notifySystemError(context: string, error: string): Promise<NotifyResult> {
  return notify(
    'SYSTEM_ERROR',
    `🚨 System Error`,
    `An error occurred in Traefik Manager.\n\nContext: ${context}\nError: ${error}`
  );
}

// --- Split-DNS S4: local-resolution surveillance (caller notifies on transition only) ---

async function notifyLocalDnsBlockerMissing(domainName: string, label: string, parentZone: string, expectedTxt: string): Promise<NotifyResult> {
  return notify(
    'LOCAL_DNS_BLOCKER_MISSING',
    `⚠️ TXT blocker missing: ${domainName}`,
    `The wildcard-cascade TXT blocker of the locally resolved domain "${domainName}" is no longer published.\n\n` +
    `Re-create a TXT record "${label}" in zone ${parentZone} with the value:\n${expectedTxt}\n\n` +
    `Without it, sub-subdomains of ${domainName} may cascade to the public wildcard.`
  );
}

async function notifyLocalDnsLeak(domainName: string, probeName: string, resolvers: string[]): Promise<NotifyResult> {
  return notify(
    'LOCAL_DNS_LEAK',
    `🔴 Local sub-domains leaking publicly: ${domainName}`,
    `A random probe under "${domainName}" (${probeName}) resolves on public resolvers: ${resolvers.join(', ')}.\n\n` +
    `The public wildcard is cascading into the locally resolved sub-domains. Check the TXT blocker and the provider's wildcard record.`
  );
}

async function notifyLocalDnsDown(domainNames: string[], error: string | null): Promise<NotifyResult> {
  return notify(
    'LOCAL_DNS_DOWN',
    `🔴 Internal DNS unreachable (${domainNames.length} local domain${domainNames.length > 1 ? 's' : ''})`,
    `Technitium does not answer; the locally resolved domains cannot be served on the LAN:\n${domainNames.map(n => `- ${n}`).join('\n')}` +
    (error ? `\n\nError: ${error}` : '')
  );
}

export {
  notifyLocalDnsBlockerMissing,
  notifyLocalDnsLeak,
  notifyLocalDnsDown,
  notifyContainerUpdateAvailable,
  notifyContainerUpdated,
  notifyContainerStopped,
  notifyContainerStarted,
  notifyCertificateExpiring,
  notifyCertificateDefaultServed,
  notifyCertificateRenewed,
  notifyCertificateRenewalFailed,
  notifyBackupCompleted,
  notifyBackupFailed,
  notifyServiceUnhealthy,
  notifyServiceRecovered,
  notifySystemError
};
