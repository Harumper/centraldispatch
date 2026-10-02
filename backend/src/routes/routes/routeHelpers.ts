// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Shared helpers for the route CRUD/action handlers: service-URL
 * normalization, WAF auto-redeploy, and duplicate-address detection.
 */
import prisma from '../../config/database.js';
import wafService from '../../services/wafService.js';

/**
 * Validate and normalize service URL based on route type
 */
export function validateServiceUrl(serviceUrl: string, routeType: string) {
  if (!serviceUrl) return serviceUrl;

  if (routeType === 'HTTP') {
    if (serviceUrl.startsWith('tcp://') || serviceUrl.startsWith('udp://')) {
      return serviceUrl.replace(/^tcp:\/\//, 'http://').replace(/^udp:\/\//, 'http://');
    } else if (!serviceUrl.startsWith('http://') && !serviceUrl.startsWith('https://')) {
      return `http://${serviceUrl}`;
    }
  } else if (routeType === 'TCP') {
    if (serviceUrl.startsWith('http://') || serviceUrl.startsWith('https://')) {
      return serviceUrl.replace(/^https?:\/\//, 'tcp://');
    } else if (!serviceUrl.startsWith('tcp://')) {
      return `tcp://${serviceUrl}`;
    }
  } else if (routeType === 'UDP') {
    if (!serviceUrl.startsWith('udp://')) {
      return `udp://${serviceUrl.replace(/^.*:\/\//, '')}`;
    }
  }

  return serviceUrl;
}

/**
 * Auto-redeploy WAF container when routes change
 * This triggers a container restart with updated settings
 */
export async function autoRedeployWafIfNeeded(traefikId: string) {
  if (!traefikId) return;

  try {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: traefikId },
      select: { wafEnabled: true, wafContainerName: true, name: true }
    });

    // Only redeploy if WAF is enabled and container exists
    if (dispatcher?.wafEnabled && dispatcher?.wafContainerName) {
      console.log(`[Route Change] Auto-redeploying WAF for dispatcher ${dispatcher.name}`);
      await wafService.redeploy(traefikId);
    }
  } catch (err) {
    console.error('[Route Change] Auto-redeploy WAF failed:', (err as Error).message);
  }
}

interface RouteAddress {
  domainId: string;
  subdomain?: string | null;
  pathPrefix?: string | null;
  excludeId?: string;
}

/**
 * Find an existing route occupying the same (domain, subdomain, pathPrefix)
 * address. Two routes sharing it would produce conflicting Traefik routers
 * for the same Host+Path. Pass excludeId to skip the route being updated.
 */
export async function findDuplicateRoute({ domainId, subdomain, pathPrefix, excludeId }: RouteAddress) {
  return prisma.route.findFirst({
    where: {
      domainId,
      subdomain: subdomain || '@',
      pathPrefix: pathPrefix || null,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true, name: true, subdomain: true, pathPrefix: true },
  });
}
