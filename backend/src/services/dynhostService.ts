import { encrypt } from '../utils/encryption.js';
import prisma from '../config/database.js';
import { updateDynHost } from './dynhost/providers.js';
export { updateDynHost };

// IP detection services (fallback chain)
const IP_SERVICES: string[] = [
  'https://api.ipify.org?format=json',
  'https://ifconfig.me/ip',
  'https://icanhazip.com',
];

interface DynHostCheckResult {
  success?: boolean;
  changed?: boolean;
  skipped?: boolean;
  reason?: string;
  ip?: string;
  previousIp?: string | null;
  newIp?: string;
  message?: string;
  error?: string;
}

interface DynHostCheckAllResult extends DynHostCheckResult {
  id: string;
  hostname: string;
}

interface EncryptedCredentials {
  username: string;
  password: string;
}

/**
 * Get public IP address
 */
export async function getPublicIp(): Promise<string> {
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
    } catch (error: unknown) {
      console.warn(`IP service ${service} failed:`, error instanceof Error ? error.message : String(error));
      continue;
    }
  }
  throw new Error('Failed to get public IP from all services');
}

/**
 * Check and update a single DynHost config if IP changed
 */
export async function checkAndUpdateConfig(configId: string): Promise<DynHostCheckResult> {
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
      // A recorded failure must not outlive the next successful check. Before,
      // lastError was only cleared on the "IP changed" path, so one transient
      // outage (e.g. the public-IP lookup failing for every config in a single
      // cron cycle) stuck as an error until the public IP happened to move.
      // Write only when there is something to clear — this runs every minute.
      if (config.lastError) {
        await prisma.dynHostConfig.update({
          where: { id: configId },
          data: { lastError: null }
        });
      }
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

  } catch (error: unknown) {
    // Update error in database
    await prisma.dynHostConfig.update({
      where: { id: configId },
      data: {
        lastError: error instanceof Error ? error.message : (typeof error === 'object' && error !== null ? JSON.stringify(error) : String(error)),
        lastUpdate: new Date()
      }
    });

    console.error(`DynHost error for ${config.hostname}:`, error instanceof Error ? error.message : String(error));

    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

/**
 * Check all enabled DynHost configs that need updating
 */
export async function checkAllDynHosts(): Promise<DynHostCheckAllResult[]> {
  const now = new Date();

  // Get all enabled configs
  const configs = await prisma.dynHostConfig.findMany({
    where: { enabled: true }
  });

  const results: DynHostCheckAllResult[] = [];

  for (const config of configs) {
    // Check if interval has passed
    const lastCheck = config.lastUpdate || new Date(0);
    const secondsSinceLastCheck = (now.getTime() - lastCheck.getTime()) / 1000;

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
export function encryptCredentials(username: string, password: string): EncryptedCredentials {
  return {
    username: encrypt(username) ?? '',
    password: encrypt(password) ?? ''
  };
}

export default {
  getPublicIp,
  updateDynHost,
  checkAndUpdateConfig,
  checkAllDynHosts,
  encryptCredentials
};
