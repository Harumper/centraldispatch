// ===========================================
// Local Domain Manager
// Setup and teardown of local DNS domains
// ===========================================

import type { DnsApiClient, SetupLocalDomainResult } from './types.js';
import { createZone, addRecord, deleteRecord } from './recordManager.js';

const DNS_SERVER_IP: string = process.env.DNS_SERVER_IP || '127.0.0.1';

/**
 * Setup a local domain with DNS and prepare for mkcert.
 * Creates the zone and adds A record pointing to server IP.
 */
async function setupLocalDomain(
  client: DnsApiClient,
  domain: string,
  serverIp: string = DNS_SERVER_IP
): Promise<SetupLocalDomainResult> {
  // Extract base zone from domain (e.g., "app.home.local" -> "home.local")
  const parts = domain.split('.');
  let zone = domain;
  let subdomain = '@';

  // If domain has more than 2 parts, treat the last 2 as the zone
  if (parts.length > 2) {
    zone = parts.slice(-2).join('.');
    subdomain = parts.slice(0, -2).join('.');
  }

  // Create zone if it doesn't exist
  await createZone(client, zone);

  // Add A record
  await addRecord(client, zone, {
    subdomain,
    type: 'A',
    value: serverIp,
    ttl: 300
  });

  // Also add wildcard for subdomains
  if (subdomain === '@') {
    await addRecord(client, zone, {
      subdomain: '*',
      type: 'A',
      value: serverIp,
      ttl: 300
    });
  }

  return {
    zone,
    subdomain,
    serverIp,
    success: true
  };
}

/**
 * Remove a local domain setup
 */
async function removeLocalDomain(
  client: DnsApiClient,
  domain: string
): Promise<{ success: boolean }> {
  const parts = domain.split('.');
  let zone = domain;
  let subdomain = '@';

  if (parts.length > 2) {
    zone = parts.slice(-2).join('.');
    subdomain = parts.slice(0, -2).join('.');
  }

  try {
    await deleteRecord(client, zone, {
      subdomain,
      type: 'A',
      value: DNS_SERVER_IP
    });

    // If it was a root domain, also remove wildcard
    if (subdomain === '@') {
      try {
        await deleteRecord(client, zone, {
          subdomain: '*',
          type: 'A',
          value: DNS_SERVER_IP
        });
      } catch (e: unknown) {
        // Wildcard might not exist
      }
    }

    return { success: true };
  } catch (error: unknown) {
    console.error(`Failed to remove local domain ${domain}:`, error);
    throw error;
  }
}

export { setupLocalDomain, removeLocalDomain };
