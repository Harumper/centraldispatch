// SPDX-License-Identifier: AGPL-3.0-or-later
import { decrypt } from '../../utils/encryption.js';
import ovhService from '../ovhService.js';

interface DynHostConfig {
  hostname: string;
  username: string;
  password: string;
  provider: string;
  domain?: {
    name: string;
  };
}

interface DynHostResult {
  success: boolean;
  message: string;
}

interface OvhCredential {
  appKey?: string | null;
  appSecret?: string | null;
  consumerKey?: string | null;
  endpoint?: string | null;
}

interface CloudflareListResponse {
  success: boolean;
  result?: Array<{ id: string }>;
  errors?: Array<{ message: string }>;
}

interface CloudflareUpdateResponse {
  success: boolean;
  errors?: Array<{ message: string }>;
}

/** Provider pushes hang the whole (sequential) cycle if they never answer: bounded like getPublicIp. */
function providerTimeoutMs(): number {
  return Number(process.env.DYNHOST_PROVIDER_TIMEOUT_MS) || 15000;
}

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), providerTimeoutMs());
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error: unknown) {
    if (controller.signal.aborted) throw new Error(`Provider request timed out after ${providerTimeoutMs()}ms: ${url.split('?')[0]}`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * DynDNS2 protocol, shared by OVH DynHost, No-IP and DynDNS (they only differ by
 * endpoint): GET <endpoint>?hostname=&myip= with Basic auth; the body starts
 * with `good` or `nochg` on success, else an error code.
 */
async function updateDynDns2(config: DynHostConfig, ip: string, endpoint: string, label: string): Promise<DynHostResult> {
  const sep = endpoint.includes('?') ? '' : '?';
  const url: string = `${endpoint}${sep}hostname=${encodeURIComponent(config.hostname)}&myip=${encodeURIComponent(ip)}`;

  const username: string | null = decrypt(config.username);
  const password: string | null = decrypt(config.password);
  if (!username || !password) {
    throw new Error(`Failed to decrypt ${label} DynHost credentials — check ENCRYPTION_KEY`);
  }
  const auth: string = Buffer.from(`${username}:${password}`).toString('base64');

  const response: Response = await fetchWithTimeout(url, {
    method: 'GET',
    headers: {
      'Authorization': `Basic ${auth}`,
      'User-Agent': 'Traefik-Manager/1.0'
    }
  });

  const text: string = await response.text();

  // DynDNS2 returns: good <IP>, nochg <IP>, or error codes (badauth, nohost, abuse…)
  if (text.startsWith('good') || text.startsWith('nochg')) {
    return { success: true, message: text.trim() };
  }

  throw new Error(`${label} error: ${text.trim()}`);
}

/** Update DynHost for OVH (DynDNS2 protocol) */
export async function updateOvhDynHost(config: DynHostConfig, ip: string): Promise<DynHostResult> {
  return updateDynDns2(config, ip, 'https://www.ovh.com/nic/update?system=dyndns&', 'OVH DynHost');
}

/** Update DynHost for No-IP (DynDNS2 protocol) */
export async function updateNoIpDynHost(config: DynHostConfig, ip: string): Promise<DynHostResult> {
  return updateDynDns2(config, ip, 'https://dynupdate.no-ip.com/nic/update', 'No-IP');
}

/** Update DynHost for DynDNS (DynDNS2 protocol) */
export async function updateDynDns(config: DynHostConfig, ip: string): Promise<DynHostResult> {
  return updateDynDns2(config, ip, 'https://members.dyndns.org/v3/update', 'DynDNS');
}

/**
 * Update DNS record via Cloudflare API
 * For Cloudflare, username = zone_id, password = api_token
 * hostname format: record_id or auto-detect from hostname
 */
export async function updateCloudflare(config: DynHostConfig, ip: string): Promise<DynHostResult> {
  const zoneId: string | null = decrypt(config.username);
  const apiToken: string | null = decrypt(config.password);
  if (!zoneId || !apiToken) {
    throw new Error('Failed to decrypt Cloudflare credentials — check ENCRYPTION_KEY');
  }
  const hostname: string = config.hostname;

  // First, find the record ID
  const listUrl: string = `https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records?type=A&name=${hostname}`;

  const listResponse: Response = await fetchWithTimeout(listUrl, {
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json'
    }
  });

  const listData: CloudflareListResponse = await listResponse.json() as CloudflareListResponse;

  if (!listData.success || !listData.result || listData.result.length === 0) {
    throw new Error(`Cloudflare: Record not found for ${hostname}`);
  }

  const recordId: string = listData.result[0].id;

  // Update the record
  const updateUrl: string = `https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records/${recordId}`;

  const updateResponse: Response = await fetchWithTimeout(updateUrl, {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      content: ip
    })
  });

  const updateData: CloudflareUpdateResponse = await updateResponse.json() as CloudflareUpdateResponse;

  if (!updateData.success) {
    throw new Error(`Cloudflare: ${updateData.errors?.[0]?.message || 'Update failed'}`);
  }

  return { success: true, message: `Updated to ${ip}` };
}

/**
 * Update DNS record via OVH REST API
 * Uses the OVH credentials associated with the domain
 * Works with both OVH Europe (ovh-eu) and OVH Canada (ovh-ca)
 */
export async function updateOvhApi(config: DynHostConfig, ip: string, ovhCredential: OvhCredential): Promise<DynHostResult> {
  if (!ovhCredential) {
    throw new Error('OVH_API requires OVH credentials to be configured on the domain');
  }

  const hostname: string = config.hostname;

  // Extract subdomain and domain from hostname
  // e.g., "www.example.com" -> subdomain: "www", domain: "example.com"
  const parts: string[] = hostname.split('.');
  if (parts.length < 2) {
    throw new Error(`Invalid hostname format: ${hostname}`);
  }

  // Find the domain name (last 2 parts for most TLDs, or handle special cases)
  const domainName: string = config.domain?.name || parts.slice(-2).join('.');
  // Apex: hostname === zone → '@'. `replace('.zone', '')` matched nothing on the
  // apex and produced subDomain = the whole zone (record "zone.zone"). A hostname
  // outside the zone is an error, not a guess.
  let subdomain: string;
  if (hostname === domainName) subdomain = '@';
  else if (hostname.endsWith(`.${domainName}`)) subdomain = hostname.slice(0, -(domainName.length + 1));
  else throw new Error(`OVH API: hostname ${hostname} is not inside zone ${domainName}`);

  try {
    // Get existing A record for this subdomain
    const client = ovhService.getClient(ovhCredential);

    // Find the record ID for this subdomain
    const recordIds = await client.requestPromised('GET', `/domain/zone/${domainName}/record`, {
      fieldType: 'A',
      subDomain: subdomain === '@' ? '' : subdomain
    }) as number[];

    if (recordIds.length === 0) {
      // Create new A record if it doesn't exist
      await client.requestPromised('POST', `/domain/zone/${domainName}/record`, {
        fieldType: 'A',
        subDomain: subdomain === '@' ? '' : subdomain,
        target: ip,
        ttl: 60
      });
      console.log(`OVH API: Created A record for ${hostname} -> ${ip}`);
    } else {
      // Update existing record
      const recordId: number = recordIds[0];
      await client.requestPromised('PUT', `/domain/zone/${domainName}/record/${recordId}`, {
        target: ip,
        ttl: 60
      });
      console.log(`OVH API: Updated A record for ${hostname} -> ${ip}`);
    }

    // Refresh the zone to apply changes
    await client.requestPromised('POST', `/domain/zone/${domainName}/refresh`);

    return { success: true, message: `Updated to ${ip} via OVH API` };
  } catch (error: unknown) {
    console.error('OVH API error:', error);
    let errorMessage: string;
    if (error instanceof Error) {
      errorMessage = error.message;
    } else if (typeof error === 'object' && error !== null) {
      // OVH API returns objects like { error: 403, message: "..." }
      const e = error as Record<string, unknown>;
      errorMessage = e.message ? String(e.message) : JSON.stringify(error);
    } else {
      errorMessage = String(error);
    }
    throw new Error(`OVH API error: ${errorMessage}`);
  }
}

/**
 * Update DynHost based on provider
 */
export async function updateDynHost(config: DynHostConfig, ip: string, ovhCredential: OvhCredential | null = null): Promise<DynHostResult> {
  switch (config.provider) {
    case 'OVH':
      return updateOvhDynHost(config, ip);
    case 'OVH_API':
      return updateOvhApi(config, ip, ovhCredential!);
    case 'NOIP':
      return updateNoIpDynHost(config, ip);
    case 'DYNDNS':
      return updateDynDns(config, ip);
    case 'CLOUDFLARE':
      return updateCloudflare(config, ip);
    default:
      throw new Error(`Unknown DynHost provider: ${config.provider}`);
  }
}
