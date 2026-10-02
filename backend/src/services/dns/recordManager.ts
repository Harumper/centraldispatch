// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// DNS Record Manager
// Zone and record CRUD operations against Technitium DNS
// ===========================================

import type { DnsApiClient, DnsApiResponse, DnsRecord, DeleteRecordParams } from './types.js';

/**
 * List all zones
 */
async function listZones(client: DnsApiClient): Promise<Record<string, unknown>[]> {
  const data = await client.apiRequest('/api/zones/list');
  return (data.response?.zones as Record<string, unknown>[]) || [];
}

/**
 * Create a new primary zone
 */
async function createZone(client: DnsApiClient, domain: string): Promise<DnsApiResponse> {
  try {
    const data = await client.apiRequest('/api/zones/create', {
      zone: domain,
      type: 'Primary'
    });
    console.log(`DNS Zone created: ${domain}`);
    return data;
  } catch (error: unknown) {
    // Zone might already exist
    if (error instanceof Error && error.message.includes('already exists')) {
      console.log(`DNS Zone already exists: ${domain}`);
      return { status: 'ok', exists: true } as DnsApiResponse;
    }
    throw error;
  }
}

/**
 * Delete a zone
 */
async function deleteZone(client: DnsApiClient, domain: string): Promise<boolean> {
  try {
    await client.apiRequest('/api/zones/delete', { zone: domain });
    console.log(`DNS Zone deleted: ${domain}`);
    return true;
  } catch (error: unknown) {
    console.error(`Failed to delete zone ${domain}:`, error);
    throw error;
  }
}

/**
 * Get records for a zone (single domain).
 */
async function getRecords(client: DnsApiClient, zone: string, subdomain: string = '@'): Promise<Record<string, unknown>[]> {
  const data = await client.apiRequest('/api/zones/records/get', {
    zone,
    domain: subdomain === '@' ? zone : `${subdomain}.${zone}`
  });
  return (data.response?.records as Record<string, unknown>[]) || [];
}

/**
 * List every record of a zone (apex, all subdomains, wildcards).
 * Uses Technitium's listZone flag.
 */
async function getAllRecords(client: DnsApiClient, zone: string): Promise<Record<string, unknown>[]> {
  const data = await client.apiRequest('/api/zones/records/get', {
    zone,
    domain: zone,
    listZone: 'true',
  });
  return (data.response?.records as Record<string, unknown>[]) || [];
}

/**
 * Add a DNS record
 */
async function addRecord(
  client: DnsApiClient,
  zone: string,
  { subdomain = '@', type = 'A', value, ttl = 3600, priority }: DnsRecord
): Promise<DnsApiResponse> {
  const domain = subdomain === '@' ? zone : `${subdomain}.${zone}`;

  const params: Record<string, string | number | boolean> = {
    zone,
    domain,
    type,
    ttl,
    overwrite: 'true'
  };

  // Set value based on record type
  switch (type) {
    case 'A':
    case 'AAAA':
      params.ipAddress = value;
      break;
    case 'CNAME':
      params.cname = value;
      break;
    case 'MX':
      params.exchange = value;
      params.preference = priority || 10;
      break;
    case 'TXT':
      params.text = value;
      break;
    case 'SRV':
      params.targetName = value;
      params.priority = priority || 0;
      break;
    default:
      params.value = value;
  }

  const data = await client.apiRequest('/api/zones/records/add', params);
  console.log(`DNS Record added: ${type} ${domain} -> ${value}`);
  return data;
}

/**
 * Delete a DNS record
 */
async function deleteRecord(
  client: DnsApiClient,
  zone: string,
  { subdomain = '@', type = 'A', value }: DeleteRecordParams
): Promise<boolean> {
  const domain = subdomain === '@' ? zone : `${subdomain}.${zone}`;

  const params: Record<string, string | number | boolean> = {
    zone,
    domain,
    type
  };

  // Set value based on record type
  switch (type) {
    case 'A':
    case 'AAAA':
      params.ipAddress = value;
      break;
    case 'CNAME':
      params.cname = value;
      break;
    default:
      params.value = value;
  }

  try {
    await client.apiRequest('/api/zones/records/delete', params);
    console.log(`DNS Record deleted: ${type} ${domain}`);
    return true;
  } catch (error: unknown) {
    console.error(`Failed to delete record ${domain}:`, error);
    throw error;
  }
}

export { listZones, createZone, deleteZone, getRecords, getAllRecords, addRecord, deleteRecord };
