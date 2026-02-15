/**
 * WAF Container Operations
 * Deploy, undeploy, and redeploy WAF containers for dispatchers.
 */

import Docker from 'dockerode';
import fs from 'fs/promises';
import path from 'path';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import {
  getContainerName,
  getParanoiaLevel,
  getModSecRuleEngine,
  generateExclusionsConfig,
  createContainer
} from './wafConfigGenerator.js';
import type { WafExclusion } from '../../types/index.js';
import { getRoutesForDispatcher } from './wafStatusOps.js';

const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });
const WAF_CONFIG_DIR: string = process.env.WAF_CONFIG_DIR || '/app/waf-configs';

export interface WafDeployResult {
  success: boolean;
  containerName: string;
  routesTotal: number;
  routesProtected: number;
  exclusionsCount: number;
}

export interface WafUndeployResult {
  success: boolean;
}

export interface WafRedeployResult {
  success: boolean;
  error?: string;
  containerName?: string;
  routesTotal?: number;
  routesProtected?: number;
  exclusionsCount?: number;
}

/** Deploy WAF container for a dispatcher */
export async function deploy(dispatcherId: string): Promise<WafDeployResult> {
  const dispatcher = await prisma.traefikInstance.findUnique({
    where: { id: dispatcherId },
    include: { parent: true }
  });

  if (!dispatcher) throw new Error('Dispatcher not found');
  if (dispatcher.role !== 'DISPATCHER') throw new Error('WAF only for DISPATCHER');
  if (!dispatcher.wafEnabled) throw new Error('WAF not enabled on dispatcher');

  const containerName = getContainerName(dispatcher);
  const networkName = dispatcher.dockerNetwork || dispatcher.parent?.dockerNetwork || 'traefik_network';
  const backendUrl = `http://${dispatcher.containerName}:80`;
  const paranoia = getParanoiaLevel(dispatcher.wafLevel);
  const ruleEngine = getModSecRuleEngine(dispatcher.wafMode);
  const exclusionsPath = await generateExclusionsConfig(dispatcher);

  console.log(`[WafService] Deploying ${containerName} for ${dispatcher.name}`);
  console.log(`[WafService] Mode: ${ruleEngine}, Paranoia: ${paranoia}, Backend: ${backendUrl}`);

  // Check if container already exists
  try {
    const existing = docker.getContainer(containerName);
    await existing.inspect();
    console.log(`[WafService] Recreating container to apply config...`);
    await existing.stop().catch(() => {});
    await existing.remove();
    await createContainer(dispatcher, containerName, networkName, backendUrl, exclusionsPath);
  } catch (err: unknown) {
    if ((err as { statusCode?: number }).statusCode === 404) {
      await createContainer(dispatcher, containerName, networkName, backendUrl, exclusionsPath);
      console.log(`[WafService] Created and started ${containerName}`);
    } else {
      throw err;
    }
  }

  await prisma.traefikInstance.update({
    where: { id: dispatcherId },
    data: { wafContainerName: containerName }
  });

  const routes = await getRoutesForDispatcher(dispatcherId);
  const routesProtected = routes.filter((r) =>
    r.wafEnabled === true || (r.wafEnabled === null && dispatcher.wafEnabled)
  ).length;
  const exclusions = (dispatcher.wafExclusions as unknown as WafExclusion[]) || [];

  return {
    success: true,
    containerName,
    routesTotal: routes.length,
    routesProtected,
    exclusionsCount: exclusions.length
  };
}

/** Undeploy WAF container */
export async function undeploy(dispatcherId: string): Promise<WafUndeployResult> {
  const dispatcher = await prisma.traefikInstance.findUnique({
    where: { id: dispatcherId }
  });

  if (!dispatcher?.wafContainerName) {
    return { success: true };
  }

  const containerName = dispatcher.wafContainerName;

  try {
    const container = docker.getContainer(containerName);
    await container.stop().catch(() => {});
    await container.remove();
    console.log(`[WafService] Removed container ${containerName}`);
  } catch (err: unknown) {
    if ((err as { statusCode?: number }).statusCode !== 404) throw err;
  }

  try {
    const configDir = path.join(WAF_CONFIG_DIR, dispatcher.containerName);
    await fs.rm(configDir, { recursive: true, force: true });
  } catch (err: unknown) {
    console.warn(`[WafService] Could not clean up config dir:`, err instanceof Error ? err.message : String(err));
  }

  await prisma.traefikInstance.update({
    where: { id: dispatcherId },
    data: { wafContainerName: null }
  });

  console.log(`[WafService] Undeployed ${containerName}`);
  return { success: true };
}

/** Redeploy WAF container (when settings change) */
export async function redeploy(dispatcherId: string): Promise<WafRedeployResult> {
  const dispatcher = await prisma.traefikInstance.findUnique({
    where: { id: dispatcherId }
  });

  if (!dispatcher?.wafEnabled) {
    return { success: false, error: 'WAF not enabled' };
  }

  return deploy(dispatcherId);
}

/** Update WAF exclusions and redeploy */
export async function updateExclusions(dispatcherId: string, exclusions: WafExclusion[]): Promise<WafRedeployResult & { message?: string }> {
  if (!Array.isArray(exclusions)) {
    throw new Error('Exclusions must be an array');
  }

  for (const exclusion of exclusions) {
    if (!exclusion.path || !exclusion.ruleIds || !Array.isArray(exclusion.ruleIds)) {
      throw new Error('Each exclusion must have path and ruleIds array');
    }
  }

  await prisma.traefikInstance.update({
    where: { id: dispatcherId },
    data: { wafExclusions: exclusions as unknown as Prisma.InputJsonValue }
  });

  const dispatcher = await prisma.traefikInstance.findUnique({
    where: { id: dispatcherId }
  });

  if (dispatcher?.wafContainerName) {
    return redeploy(dispatcherId);
  }

  return { success: true, message: 'Exclusions saved. Redeploy WAF to apply.' };
}
