// SPDX-License-Identifier: AGPL-3.0-or-later
import net from 'net';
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
      const candidate: string = service.includes('ipify')
        ? String((JSON.parse(text) as { ip?: unknown }).ip ?? '').trim()
        : text.trim();

      // Fail-safe: a captive portal / proxy answering 200 with an HTML page (or an
      // empty body) must never become lastIp nor be pushed to a provider.
      if (net.isIP(candidate) === 0) {
        console.warn(`IP service ${service} returned a non-IP value (${JSON.stringify(candidate.slice(0, 40))}), trying next`);
        continue;
      }
      return candidate;
    } catch (error: unknown) {
      console.warn(`IP service ${service} failed:`, error instanceof Error ? error.message : String(error));
      continue;
    }
  }
  throw new Error('Failed to get public IP from all services');
}

/** Public IP resolved once per cycle (or its failure), shared by every config of that cycle. */
export type ResolvedPublicIp = { ip: string } | { error: Error };

/**
 * Check and update a single DynHost config if IP changed.
 * `resolved` lets checkAllDynHosts share ONE public-IP lookup across configs;
 * without it (manual check route) the IP is looked up here.
 */
export async function checkAndUpdateConfig(configId: string, resolved?: ResolvedPublicIp): Promise<DynHostCheckResult> {
  const config = await prisma.dynHostConfig.findUnique({
    where: { id: configId },
    include: {
      domain: {
        include: {
          dnsCredential: true
        }
      }
    }
  });

  if (!config || !config.enabled) {
    return { skipped: true, reason: 'Config disabled or not found' };
  }

  try {
    if (resolved && 'error' in resolved) throw resolved.error;
    const currentIp = resolved ? resolved.ip : await getPublicIp();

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
    const ovhCredential = config.provider === 'OVH_API' ? config.domain?.dnsCredential : null;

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
 * Last time each config was CHECKED (not updated). `lastUpdate` in the DB is only
 * written when the IP changes or on error, so gating on it made every config
 * re-check every minute once its interval had elapsed. In-memory on purpose: a
 * restart simply checks everything once.
 */
const lastCheckedAt = new Map<string, number>();

/** Test hook: forget every check timestamp. */
export function resetDynHostCheckClock(): void {
  lastCheckedAt.clear();
}

/**
 * Check all enabled DynHost configs whose checkInterval has elapsed. The public
 * IP is resolved ONCE per cycle (lazily, only if a config is due) and shared.
 */
export async function checkAllDynHosts(): Promise<DynHostCheckAllResult[]> {
  const now = Date.now();

  // Get all enabled configs
  const configs = await prisma.dynHostConfig.findMany({
    where: { enabled: true }
  });

  const results: DynHostCheckAllResult[] = [];
  let resolved: ResolvedPublicIp | null = null;

  for (const config of configs) {
    const secondsSinceLastCheck = (now - (lastCheckedAt.get(config.id) ?? 0)) / 1000;
    if (secondsSinceLastCheck < config.checkInterval) {
      results.push({
        id: config.id,
        hostname: config.hostname,
        skipped: true,
        reason: `Next check in ${Math.ceil(config.checkInterval - secondsSinceLastCheck)}s`
      });
      continue;
    }

    if (!resolved) {
      try { resolved = { ip: await getPublicIp() }; } catch (e: unknown) { resolved = { error: e instanceof Error ? e : new Error(String(e)) }; }
    }
    lastCheckedAt.set(config.id, now);
    const result = await checkAndUpdateConfig(config.id, resolved);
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
  resetDynHostCheckClock,
  encryptCredentials
};
