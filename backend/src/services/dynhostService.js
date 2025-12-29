import { encrypt, decrypt } from '../utils/encryption.js';
import prisma from '../config/database.js';
import ovhService from './ovhService.js';

// IP detection services (fallback chain)
const IP_SERVICES = [
  'https://api.ipify.org?format=json',
  'https://ifconfig.me/ip',
  'https://icanhazip.com',
];

/**
 * Get public IP address
 */
export async function getPublicIp() {
  for (const service of IP_SERVICES) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(service, { signal: controller.signal });
      clearTimeout(timeout);

      if (!response.ok) continue;

      const text = await response.text();

      // Parse JSON if needed (ipify returns JSON)
      if (service.includes('ipify')) {
        const data = JSON.parse(text);
        return data.ip.trim();
      }

      return text.trim();
    } catch (error) {
      console.warn(`IP service ${service} failed:`, error.message);
      continue;
    }
  }
  throw new Error('Failed to get public IP from all services');
}

/**
 * Update DynHost for OVH
 * OVH uses standard DynDNS protocol
 */
async function updateOvhDynHost(config, ip) {
  const url = `https://www.ovh.com/nic/update?system=dyndns&hostname=${encodeURIComponent(config.hostname)}&myip=${ip}`;

  const username = decrypt(config.username);
  const password = decrypt(config.password);
  const auth = Buffer.from(`${username}:${password}`).toString('base64');

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Authorization': `Basic ${auth}`,
      'User-Agent': 'Traefik-Manager/1.0'
    }
  });

  const text = await response.text();

  // OVH returns: good <IP>, nochg <IP>, or error codes
  if (text.startsWith('good') || text.startsWith('nochg')) {
    return { success: true, message: text.trim() };
  }

  throw new Error(`OVH DynHost error: ${text.trim()}`);
}

/**
 * Update DynHost for No-IP
 */
async function updateNoIpDynHost(config, ip) {
  const url = `https://dynupdate.no-ip.com/nic/update?hostname=${encodeURIComponent(config.hostname)}&myip=${ip}`;

  const username = decrypt(config.username);
  const password = decrypt(config.password);
  const auth = Buffer.from(`${username}:${password}`).toString('base64');

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Authorization': `Basic ${auth}`,
      'User-Agent': 'Traefik-Manager/1.0'
    }
  });

  const text = await response.text();

  if (text.startsWith('good') || text.startsWith('nochg')) {
    return { success: true, message: text.trim() };
  }

  throw new Error(`No-IP error: ${text.trim()}`);
}

/**
 * Update DynHost for DynDNS (standard protocol)
 */
async function updateDynDns(config, ip) {
  const url = `https://members.dyndns.org/v3/update?hostname=${encodeURIComponent(config.hostname)}&myip=${ip}`;

  const username = decrypt(config.username);
  const password = decrypt(config.password);
  const auth = Buffer.from(`${username}:${password}`).toString('base64');

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Authorization': `Basic ${auth}`,
      'User-Agent': 'Traefik-Manager/1.0'
    }
  });

  const text = await response.text();

  if (text.startsWith('good') || text.startsWith('nochg')) {
    return { success: true, message: text.trim() };
  }

  throw new Error(`DynDNS error: ${text.trim()}`);
}

/**
 * Update DNS record via Cloudflare API
 * For Cloudflare, username = zone_id, password = api_token
 * hostname format: record_id or auto-detect from hostname
 */
async function updateCloudflare(config, ip) {
  const zoneId = decrypt(config.username);
  const apiToken = decrypt(config.password);
  const hostname = config.hostname;

  // First, find the record ID
  const listUrl = `https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records?type=A&name=${hostname}`;

  const listResponse = await fetch(listUrl, {
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json'
    }
  });

  const listData = await listResponse.json();

  if (!listData.success || !listData.result || listData.result.length === 0) {
    throw new Error(`Cloudflare: Record not found for ${hostname}`);
  }

  const recordId = listData.result[0].id;

  // Update the record
  const updateUrl = `https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records/${recordId}`;

  const updateResponse = await fetch(updateUrl, {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      content: ip
    })
  });

  const updateData = await updateResponse.json();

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
async function updateOvhApi(config, ip, ovhCredential) {
  if (!ovhCredential) {
    throw new Error('OVH_API requires OVH credentials to be configured on the domain');
  }

  const hostname = config.hostname;

  // Extract subdomain and domain from hostname
  // e.g., "www.example.com" -> subdomain: "www", domain: "example.com"
  const parts = hostname.split('.');
  if (parts.length < 2) {
    throw new Error(`Invalid hostname format: ${hostname}`);
  }

  // Find the domain name (last 2 parts for most TLDs, or handle special cases)
  const domainName = config.domain?.name || parts.slice(-2).join('.');
  const subdomain = hostname.replace(`.${domainName}`, '') || '@';

  try {
    // Get existing A record for this subdomain
    const client = ovhService.getClient(ovhCredential);

    // Find the record ID for this subdomain
    const recordIds = await client.requestPromised('GET', `/domain/zone/${domainName}/record`, {
      fieldType: 'A',
      subDomain: subdomain === '@' ? '' : subdomain
    });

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
      const recordId = recordIds[0];
      await client.requestPromised('PUT', `/domain/zone/${domainName}/record/${recordId}`, {
        target: ip,
        ttl: 60
      });
      console.log(`OVH API: Updated A record for ${hostname} -> ${ip}`);
    }

    // Refresh the zone to apply changes
    await client.requestPromised('POST', `/domain/zone/${domainName}/refresh`);

    return { success: true, message: `Updated to ${ip} via OVH API` };
  } catch (error) {
    console.error('OVH API error:', error);
    throw new Error(`OVH API error: ${error.message}`);
  }
}

/**
 * Update DynHost based on provider
 */
export async function updateDynHost(config, ip, ovhCredential = null) {
  switch (config.provider) {
    case 'OVH':
      return updateOvhDynHost(config, ip);
    case 'OVH_API':
      return updateOvhApi(config, ip, ovhCredential);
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

/**
 * Check and update a single DynHost config if IP changed
 */
export async function checkAndUpdateConfig(configId) {
  const config = await prisma.dynHostConfig.findUnique({
    where: { id: configId },
    include: {
      domain: {
        include: {
          ovhCredential: true
        }
      }
    }
  });

  if (!config || !config.enabled) {
    return { skipped: true, reason: 'Config disabled or not found' };
  }

  try {
    const currentIp = await getPublicIp();

    // Check if IP changed
    if (config.lastIp === currentIp) {
      return {
        success: true,
        changed: false,
        ip: currentIp,
        message: 'IP unchanged'
      };
    }

    // Get OVH credentials if using OVH_API provider
    const ovhCredential = config.provider === 'OVH_API' ? config.domain?.ovhCredential : null;

    // Update DynHost
    const result = await updateDynHost(config, currentIp, ovhCredential);

    // Update database
    await prisma.dynHostConfig.update({
      where: { id: configId },
      data: {
        lastIp: currentIp,
        lastUpdate: new Date(),
        lastError: null
      }
    });

    console.log(`DynHost updated: ${config.hostname} -> ${currentIp}`);

    return {
      success: true,
      changed: true,
      previousIp: config.lastIp,
      newIp: currentIp,
      message: result.message
    };

  } catch (error) {
    // Update error in database
    await prisma.dynHostConfig.update({
      where: { id: configId },
      data: {
        lastError: error.message,
        lastUpdate: new Date()
      }
    });

    console.error(`DynHost error for ${config.hostname}:`, error.message);

    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Check all enabled DynHost configs that need updating
 */
export async function checkAllDynHosts() {
  const now = new Date();

  // Get all enabled configs
  const configs = await prisma.dynHostConfig.findMany({
    where: { enabled: true }
  });

  const results = [];

  for (const config of configs) {
    // Check if interval has passed
    const lastCheck = config.lastUpdate || new Date(0);
    const secondsSinceLastCheck = (now - lastCheck) / 1000;

    if (secondsSinceLastCheck < config.checkInterval) {
      results.push({
        id: config.id,
        hostname: config.hostname,
        skipped: true,
        reason: `Next check in ${Math.ceil(config.checkInterval - secondsSinceLastCheck)}s`
      });
      continue;
    }

    const result = await checkAndUpdateConfig(config.id);
    results.push({
      id: config.id,
      hostname: config.hostname,
      ...result
    });
  }

  return results;
}

/**
 * Encrypt credentials for storage
 */
export function encryptCredentials(username, password) {
  return {
    username: encrypt(username),
    password: encrypt(password)
  };
}

export default {
  getPublicIp,
  updateDynHost,
  checkAndUpdateConfig,
  checkAllDynHosts,
  encryptCredentials
};
