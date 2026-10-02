// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Local Domain Manager
// Setup and teardown of local DNS domains
// ===========================================

import type { DnsApiClient, SetupLocalDomainResult } from './types.js';
import { createZone, deleteZone, addRecord } from './recordManager.js';

const DNS_SERVER_IP: string = process.env.DNS_SERVER_IP || '127.0.0.1';

/**
 * Setup a local domain with DNS.
 *
 * The input is always treated as the zone itself, with apex (@) and wildcard
 * (*) A records pointing to `serverIp`. This is what split-DNS workflows
 * expect: creating `lab.example.com` produces a Technitium zone of that
 * exact name (not a record under `example.com`), so subsequent records
 * like `nas.lab.example.com` can be added under it.
 */
async function setupLocalDomain(
  client: DnsApiClient,
  domain: string,
  serverIp: string = DNS_SERVER_IP
): Promise<SetupLocalDomainResult> {
  const zone = domain;

  await createZone(client, zone);

  await addRecord(client, zone, {
    subdomain: '@',
    type: 'A',
    value: serverIp,
    ttl: 300,
  });

  await addRecord(client, zone, {
    subdomain: '*',
    type: 'A',
    value: serverIp,
    ttl: 300,
  });

  return {
    zone,
    subdomain: '@',
    serverIp,
    success: true,
  };
}

/**
 * Remove a local domain — drops the whole Technitium zone.
 * Mirrors the setup contract: the input is the zone itself.
 */
async function removeLocalDomain(
  client: DnsApiClient,
  domain: string
): Promise<{ success: boolean }> {
  try {
    await deleteZone(client, domain);
    return { success: true };
  } catch (error: unknown) {
    console.error(`Failed to remove local domain ${domain}:`, error);
    throw error;
  }
}

export { setupLocalDomain, removeLocalDomain };
