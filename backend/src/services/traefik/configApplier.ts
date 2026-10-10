// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Config Applier
 * Handles auto-applying Traefik configuration after modifications,
 * batch-applying dirty instances, and querying Docker-discovered routes.
 */

import prisma from '../../config/database.js';
import { logError } from '../errorLogService.js';

// Q1 extraction: same public surface as before.
import { ensureErrorPages } from './errorPagesContainer.js';
import { ensureAcmeChannelIfFiles } from '../certSocle/master/acmeChannel.js';
import { ensureDispatcherChannelFor } from './dispatcherTls/dispatcherEnv.js';
export { getDockerRoutes, syncDockerBackends } from './liveRoutesReader.js';
import { configAppliesTotal, configApplyDuration } from '../metrics/registry.js';

/** Result from autoApplyConfig */
interface AutoApplyResult {
  applied: boolean;
  instanceName?: string;
  reason?: string;
  error?: string;
}

/** Result from autoApplyAllDirty */
interface AutoApplyAllResult {
  applied: number;
  total?: number;
  message?: string;
  results?: Array<AutoApplyResult & { id: string }>;
  error?: string;
}

/**
 * Auto-apply configuration for an instance.
 * Called after modifications to domains, routes, etc.
 * Regenerates the config and marks the instance as clean.
 * @param instanceId - The instance ID
 * @param generateConfigFn - Callback to generate config (avoids circular dep)
 * @returns { applied, instanceName?, reason?, error? }
 */
export async function autoApplyConfig(
  instanceId: string,
  generateConfigFn: (id: string) => Promise<void>
): Promise<AutoApplyResult> {
  let instance: { id: string; name: string; role: string; status: string; containerName: string; parentId: string | null } | null = null;
  try {
    // Check if instance exists and is deployed
    instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId },
      select: { id: true, name: true, role: true, status: true, containerName: true, parentId: true }
    });

    if (!instance) {
      console.warn(`[AutoApply] Instance ${instanceId} not found`);
      return { applied: false, reason: 'Instance not found' };
    }

    // Generate new config
    console.log(`[AutoApply] Regenerating config for ${instance.name}...`);
    const timerEnd = configApplyDuration.startTimer();
    await generateConfigFn(instanceId);
    timerEnd();

    // Mark as clean
    await prisma.traefikInstance.update({
      where: { id: instanceId },
      data: {
        configDirty: false,
        lastConfigAppliedAt: new Date()
      }
    });

    console.log(`[AutoApply] Config applied for ${instance.name}`);
    // the config now references the Master's error-page container: make sure it exists (idempotent, never throws)
    if (instance.role === 'MASTER') { await ensureErrorPages(instance); await ensureAcmeChannelIfFiles(instance); }
    else await ensureDispatcherChannelFor(instance); // lot 5: a terminating Dispatcher ↔ CD's broker (never throws)

    // If this instance has a parent, also regenerate parent's config
    // (because Master routes to children based on their domains)
    if (instance.parentId) {
      console.log(`[AutoApply] Also updating parent config...`);
      await autoApplyConfig(instance.parentId, generateConfigFn).catch(err => {
        console.error(`[AutoApply] Parent config failed for ${instance?.parentId}:`, err);
      });
    }

    configAppliesTotal.inc({ result: 'success' });
    return { applied: true, instanceName: instance.name };
  } catch (error: unknown) {
    configAppliesTotal.inc({ result: 'failure' });
    console.error(`[AutoApply] Error applying config for ${instanceId}:`, error);

    // Log error (but don't await to avoid blocking)
    logError({
      service: 'traefikService',
      operation: 'autoApplyConfig',
      error,
      severity: 'ERROR',
      instanceId,
      instanceName: instance?.name
    }).catch(() => {}); // Ignore logging errors

    const message = error instanceof Error ? error.message : String(error);
    return { applied: false, error: message };
  }
}

/**
 * Auto-apply configuration for all dirty instances.
 * Can be called periodically or after bulk operations.
 * @param generateConfigFn - Callback to generate config (avoids circular dep)
 * @returns { applied, total?, message?, results?, error? }
 */
export async function autoApplyAllDirty(
  generateConfigFn: (id: string) => Promise<void>
): Promise<AutoApplyAllResult> {
  try {
    const dirtyInstances = await prisma.traefikInstance.findMany({
      where: { configDirty: true },
      select: { id: true, name: true }
    });

    if (dirtyInstances.length === 0) {
      return { applied: 0, message: 'No dirty instances' };
    }

    console.log(`[AutoApply] Found ${dirtyInstances.length} dirty instances`);

    const results: Array<AutoApplyResult & { id: string }> = [];
    for (const inst of dirtyInstances) {
      const result: AutoApplyResult = await autoApplyConfig(inst.id, generateConfigFn);
      results.push({ ...result, id: inst.id });
    }

    const successCount: number = results.filter(r => r.applied).length;
    console.log(`[AutoApply] Applied ${successCount}/${dirtyInstances.length} configs`);

    return { applied: successCount, total: dirtyInstances.length, results };
  } catch (error: unknown) {
    console.error('[AutoApply] Error applying all configs:', error);
    const message = error instanceof Error ? error.message : String(error);
    return { applied: 0, error: message };
  }
}
