// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF Container Operations
 * Deploy, undeploy, and redeploy WAF containers for dispatchers.
 */

import Docker from 'dockerode';
import fs from 'fs/promises';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import {
  getContainerName,
  getParanoiaLevel,
  getModSecRuleEngine,
  generateExclusionsConfig,
  createContainer,
  wafConfigDir
} from './wafConfigGenerator.js';
import { ensureWafImage, wafImageTarget } from './wafImage.js';
import type { WafExclusion } from '../../types/index.js';
import { getRoutesForDispatcher } from './wafStatusOps.js';
import { controlNetworkName } from '../traefik/dockerClient.js';
import traefikService from '../traefikService.js';

const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

/**
 * Site 3 (Lot 3B): the WAF is a sidecar of the dispatcher — it must co-reside on
 * the dispatcher's control network to reach it (`backendUrl = http://<dispatcher>`).
 * Derive that network from the SAME source of truth as the real deploy
 * (`plan.applied` for a DISPATCHER = `[controlNetworkName(self)]`), NOT the
 * vestigial `dockerNetwork` DB field (polluted with removed flat networks). A WAF
 * with no resolvable network is an invalid state → fail-fast (mirrors composeGenerator).
 */
export function resolveWafNetwork(dispatcher: { containerName: string }): string {
  if (!dispatcher.containerName) {
    throw new Error('[WafService] dispatcher has no containerName — cannot resolve WAF network');
  }
  return controlNetworkName(dispatcher.containerName);
}

export interface WafDeployResult {
  success: boolean;
  containerName: string;
  routesTotal: number;
  exclusionsCount: number;
  // False = the WAF container runs but the Master still routes DIRECTLY to the
  // dispatcher (traffic bypasses the WAF). Callers must surface this.
  masterRoutingApplied: boolean;
  masterRoutingError?: string;
}

export interface WafUndeployResult {
  success: boolean;
}

export interface WafRedeployResult {
  success: boolean;
  error?: string;
  containerName?: string;
  routesTotal?: number;
  exclusionsCount?: number;
  masterRoutingApplied?: boolean;
  masterRoutingError?: string;
}

/**
 * Re-point the Master (parent) at/away from the WAF by regenerating its config.
 * AWAITED on purpose — the deploy/undeploy result must reflect whether the route
 * flip actually happened, otherwise "deployed" can silently mean "bypassed".
 */
export async function applyMasterRouting(parentId: string | null): Promise<{ applied: boolean; error?: string }> {
  if (!parentId) return { applied: true }; // no parent → nothing to flip
  const res = await traefikService.autoApplyConfig(parentId);
  return { applied: res.applied, error: res.error || res.reason };
}

/** Deploy WAF container for a dispatcher */
export async function deploy(dispatcherId: string): Promise<WafDeployResult> {
  const dispatcher = await prisma.traefikInstance.findUnique({
    where: { id: dispatcherId },
    include: { entryPoints: true, domains: { select: { name: true, wafEnabled: true, wafMode: true, wafLevel: true, wafExclusions: true } } } // brique 4: per-domain blocks
  });

  if (!dispatcher) throw new Error('Dispatcher not found');
  if (dispatcher.role !== 'DISPATCHER') throw new Error('WAF only for DISPATCHER');
  if (!dispatcher.wafEnabled) throw new Error('WAF not enabled on dispatcher');

  const containerName = getContainerName(dispatcher);
  const networkName = resolveWafNetwork(dispatcher);
  // Proxy to the dispatcher's actual HTTP entrypoint — same lookup as the
  // Master's direct route (masterRoutingGenerator), not a hardcoded :80.
  const httpEntryPoint = dispatcher.entryPoints.find(ep => ep.routingMode === 'HTTP');
  const backendUrl = `http://${dispatcher.containerName}:${httpEntryPoint?.port || 80}`;
  const exclusionsPath = await generateExclusionsConfig(dispatcher);
  const wafDomains = dispatcher.domains.filter((d) => d.wafEnabled).map((d) => `${d.name} (${getModSecRuleEngine(d.wafMode)}, PL${getParanoiaLevel(d.wafLevel)})`);

  console.log(`[WafService] Deploying ${containerName} for ${dispatcher.name}`);
  console.log(`[WafService] Domains behind it: ${wafDomains.join(', ') || 'none'} — backend ${backendUrl}`);

  // Pull the pinned image FIRST: a recreate (redeploy, image update) must never
  // remove the running WAF and only then discover its replacement can't be pulled.
  await ensureWafImage(wafImageTarget().ref);

  // Check if container already exists — always RECREATE (never `docker restart`):
  // only a new container picks up a new image, settings or exclusions.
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

  // Flip the Master route THROUGH the WAF, now that the container is up.
  // Order matters: container first, route second (never route to a dead WAF).
  const masterRouting = await applyMasterRouting(dispatcher.parentId);
  if (!masterRouting.applied) {
    console.error(`[WafService] Master routing NOT applied — traffic still bypasses ${containerName}: ${masterRouting.error}`);
  }

  const routes = await getRoutesForDispatcher(dispatcherId);
  const exclusions = (dispatcher.wafExclusions as unknown as WafExclusion[]) || [];

  return {
    success: true,
    containerName,
    routesTotal: routes.length,
    exclusionsCount: exclusions.length,
    masterRoutingApplied: masterRouting.applied,
    masterRoutingError: masterRouting.error
  };
}

/**
 * Undeploy WAF container.
 * Order is the REVERSE of deploy: flip the Master back to direct routing FIRST,
 * remove the container second — otherwise generated.yml points at a dead WAF
 * (transient 502s, or permanent if the re-apply then fails).
 * `force` skips the abort-on-flip-failure (used when the dispatcher itself is
 * being deleted — the parent is re-applied by that flow anyway).
 */
export async function undeploy(dispatcherId: string, opts: { force?: boolean } = {}): Promise<WafUndeployResult> {
  const dispatcher = await prisma.traefikInstance.findUnique({
    where: { id: dispatcherId }
  });

  if (!dispatcher?.wafContainerName) {
    return { success: true };
  }

  const containerName = dispatcher.wafContainerName;

  // 1. Flip route back to direct (wafContainerName=null makes the generator skip the WAF)
  await prisma.traefikInstance.update({
    where: { id: dispatcherId },
    data: { wafContainerName: null }
  });
  const masterRouting = await applyMasterRouting(dispatcher.parentId);
  if (!masterRouting.applied && !opts.force) {
    // Abort + restore: the WAF stays in path — no window where the Master routes to a dead target.
    await prisma.traefikInstance.update({
      where: { id: dispatcherId },
      data: { wafContainerName: containerName }
    });
    throw new Error(`Master re-apply failed — WAF left in place: ${masterRouting.error}`);
  }

  // 2. Now the Master no longer targets the WAF — safe to remove it.
  try {
    const container = docker.getContainer(containerName);
    await container.stop().catch(() => {});
    await container.remove();
    console.log(`[WafService] Removed container ${containerName}`);
  } catch (err: unknown) {
    if ((err as { statusCode?: number }).statusCode !== 404) throw err;
  }

  try {
    const configDir = wafConfigDir(dispatcher.containerName);
    await fs.rm(configDir, { recursive: true, force: true });
  } catch (err: unknown) {
    console.warn(`[WafService] Could not clean up config dir:`, err instanceof Error ? err.message : String(err));
  }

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
