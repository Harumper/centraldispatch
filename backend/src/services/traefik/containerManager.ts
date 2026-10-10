// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Container Manager
 * Handles deploying Traefik instances as Docker containers.
 * Delegates docker-compose generation and container creation to composeGenerator.
 *
 * Re-exports generateDockerCompose and createContainer so existing
 * imports from this module continue to work (facade pattern).
 */

import path from 'path';
import fs from 'fs/promises';
import yaml from 'js-yaml';
import Docker from 'dockerode';
import prisma from '../../config/database.js';
import { docker, CONFIG_BASE_PATH, findContainerByName } from './dockerClient.js';
import { preflightInstanceTopology } from './networkPreflight.js';
import { provisionInstanceNetworks } from './networkLifecycle.js';
import { ensureErrorPages, attachErrorPagesToDispatcher } from './errorPagesContainer.js';
import { ensureAcmeChannelIfFiles } from '../certSocle/master/acmeChannel.js';
import { ensureDispatcherChannelFor } from './dispatcherTls/dispatcherEnv.js';
import { bindingsMatch, dockerPortConfig } from './portBindings.js';
import { masterHaHooks } from '../../eeRegistry.js';
import {
  generateDockerCompose,
  createContainer,
  type CredentialContext,
  type InstanceForDeploy,
  type OvhCredential,
  type DockerComposeStructure
} from './composeGenerator.js';

// Re-export everything from composeGenerator so callers that import
// from containerManager still get these symbols.
export { generateDockerCompose, createContainer };
export type { CredentialContext, InstanceForDeploy, OvhCredential, DockerComposeStructure };

/** States where the container is not running and can be replaced without interrupting traffic. */
const DEAD_STATES = new Set(['created', 'exited']);

/** Deploy result */
interface DeployInstanceResult {
  success: boolean;
  message: string;
}

/**
 * Deploy a Traefik instance container
 * @param instanceId - The instance ID
 * @param generateConfigFn - Callback to generate config (avoids circular dep)
 * @param getCredentialContextFn - Returns { globalSettings, ovhCredential } after config generation
 * @returns { success, message }
 */
export async function deployInstance(
  instanceId: string,
  generateConfigFn: (id: string) => Promise<void>,
  getCredentialContextFn?: () => CredentialContext
): Promise<DeployInstanceResult> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId },
    include: { config: true, entryPoints: true, domains: { select: { certMode: true, tlsTermination: true, certificateType: true } }, children: { select: { domains: { select: { certMode: true } } } } }
  });

  if (!instance) {
    throw new Error('Instance not found');
  }

  // Generate config first (this also loads global settings and OVH credentials)
  await generateConfigFn(instanceId);

  // Get credential context after config generation has loaded them
  const credentialContext: CredentialContext = getCredentialContextFn ? getCredentialContextFn() : {};

  const configPath: string = path.join(CONFIG_BASE_PATH, instance.containerName);

  // A2-NETLIFE: provision the app-owned cd-ctrl networks FIRST — create this
  // instance's cd-ctrl (idempotent) and hot-attach the Master, without recreating
  // it. cd-ext-* are never created. This makes a brand-new dispatcher "just work".
  await provisionInstanceNetworks(instance);

  // A2-PREFLIGHT: VERIFY before ACT. The controller (read-only) returns the safe,
  // validated `applied` network set; the generator attaches only that. cd-ctrl are
  // app-managed (created just above → present), so preflight no longer blocks on a
  // missing cd-ctrl; it still blocks on the irrecoverable (an --internal network,
  // a missing external cd-ext-*). Full diagnostic: GET /instances/:id/preflight.
  const preflight = await preflightInstanceTopology(instanceId);
  const networks: string[] = preflight.plan.applied;
  if (preflight.plan.blockers.length > 0) {
    console.warn(`[A2-PREFLIGHT] ${instance.name}: attaching [${networks.join(', ')}]; not-yet-validated → ${preflight.plan.blockers.map(b => b.code).join(', ')}`);
  }

  // Create docker-compose for this instance
  const composeContent: DockerComposeStructure = await generateDockerCompose(instance as InstanceForDeploy, configPath, credentialContext, networks);

  await fs.writeFile(
    path.join(configPath, 'docker-compose.yml'),
    yaml.dump(composeContent)
  );

  // Try to create/start container
  try {
    // Docker's `name` filter is a SUBSTRING match, so filtering on
    // `instance.containerName` ALSO returns siblings such as
    // `${containerName}-rollback` (created by the update flow in
    // updateOperations.ts before calling deployInstance). Select the EXACT
    // name, otherwise we restart the stopped rollback container instead of
    // creating the new one — leaving no container named `containerName` and
    // making the post-deploy verification fail with a false negative.
    const existing = await findContainerByName(instance.containerName, { client: docker });

    if (existing) {
      const container: Docker.Container = docker.getContainer(existing.Id);
      if (existing.State !== 'running') {
        // A container that never started (Created) or stopped (Exited) keeps the bindings it
        // was created with: if the ports changed since, start() would replay the old ones.
        const stale = DEAD_STATES.has(existing.State)
          && !bindingsMatch((await container.inspect()).HostConfig?.PortBindings, dockerPortConfig(masterHaHooks()?.withHaPorts(instance, credentialContext.globalSettings) ?? instance).PortBindings);
        if (stale) {
          console.log(`[ContainerManager] ${instance.containerName}: ports changed since creation, recreating`);
          await container.remove({ force: true });
          await createContainer(instance as InstanceForDeploy, configPath, credentialContext, networks);
        } else {
          await container.start();
        }
      }
    } else {
      await createContainer(instance as InstanceForDeploy, configPath, credentialContext, networks);
    }

    // Branded error pages: the Master's error-page container (created/adopted), or the dispatcher on it
    if (instance.role === 'MASTER') { await ensureErrorPages(instance); await ensureAcmeChannelIfFiles(instance); await masterHaHooks()?.reconcile(instance); }
    else if (instance.parentId) {
      const parent = await prisma.traefikInstance.findUnique({ where: { id: instance.parentId }, select: { containerName: true } });
      if (parent) await attachErrorPagesToDispatcher(instance.containerName, parent.containerName);
      await ensureDispatcherChannelFor(instance); // lot 5: a terminating Dispatcher ↔ CD's broker (never throws)
    }
    return { success: true, message: 'Instance deployed' };
  } catch (error: unknown) {
    console.error('Deploy error:', error);
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to deploy: ${message}`);
  }
}
