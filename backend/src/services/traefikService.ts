// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Traefik Service — Facade
 * Delegates to sub-modules under ./traefik/ for config generation,
 * container management, lifecycle operations, logging, and auto-apply.
 *
 * Preserves the original singleton export: `export default new TraefikService()`
 */

import fs from 'fs/promises';
import path from 'path';
import yaml from 'js-yaml';
import prisma from '../config/database.js';
import { loadExtraCredentials } from './traefik/extraCredentials.js';
import { CONFIG_BASE_PATH } from './traefik/dockerClient.js';
import { generateStaticConfig } from './traefik/staticConfigGenerator.js';
import { generateDynamicConfig } from './traefik/dynamicConfigGenerator.js';
import { validateCustomDynamicConfig } from '../utils/customConfigValidator.js';
import { detectCustomConfigCollisions } from '../utils/customConfigCollisions.js';
import { deployInstance, generateDockerCompose, createContainer } from './traefik/containerManager.js';
import { stopInstance, startInstance, getInstanceStatus, updateInstance, getTraefikVersion, removeInstanceContainer } from './traefik/containerLifecycle.js';
import { writeIfChanged } from './traefik/writeIfChanged.js';
import { syncOrRequestMasterTls } from './certSocle/master/masterTls.js';
import { finishDynamicConfig, syncDispatcherCertFiles, dispatcherEnv } from './traefik/dispatcherTls/index.js';
import { teardownInstanceNetwork, type LifecycleInstance } from './traefik/networkLifecycle.js';
import { getContainerLogs, streamContainerLogs } from './traefik/logsService.js';
import { autoApplyConfig, autoApplyAllDirty, getDockerRoutes, syncDockerBackends } from './traefik/configApplier.js';
import { lanOnlyPolicy } from './traefik/lanOnly.js';
import { LIVE_ROUTE_WHERE } from './traefik/liveRoutes.js';
import { localZoneNames } from './dns/localZoneMarker.js';
import type { TraefikStaticConfig, TraefikDynamicConfig } from '../types/index.js';
import type { CredentialContext, InstanceForDeploy, DockerComposeStructure } from './traefik/containerManager.js';
import type { Prisma } from '@prisma/client';

class TraefikService {
  configBasePath: string;
  // Lot C2: no credential state on the instance — two builds in flight (a preview next to a deploy)
  // would hand one instance's DNS credentials or broker secret to another's container. The context
  // a container is created with travels with the build that loaded it (buildConfigs → credentials).

  constructor() {
    // Paths now come from dockerClient.js, but keep references for generateConfig
    this.configBasePath = CONFIG_BASE_PATH;
  }

  /**
   * PURE: load the instance and build both configs. Touches neither the disk nor
   * TraefikConfig.version — this is what the config preview must call.
   */
  async buildConfigs(instanceId: string) {
    // Fetch instance and global settings in parallel
    const [instance, globalSettings, presetRows, localZones] = await Promise.all([
      prisma.traefikInstance.findUnique({
        where: { id: instanceId },
        include: {
          domains: {
            include: {
              routes: {
                // Only routes with a LIVE service are routable: an orphan (serviceId NULL)
                // or an archived service's route must never reach Traefik.
                where: LIVE_ROUTE_WHERE,
                include: {
                  service: {
                    include: {
                      backends: { include: { backend: true, verifyAnchor: { select: { pem: true } } } } // brique 3: inline trust anchor
                    }
                  }
                }
              },
              records: { where: { traefikEnabled: true } },
              acmeCredential: { select: { id: true, provider: true } },  // L3: direct issuance → resolver per domain
              agentDeployments: { select: { consumer: { select: { backendId: true, revokedAt: true } } } } // lot passthrough P3
            }
          },
          children: {
            include: {
              domains: {
                include: {
                  routes: { where: LIVE_ROUTE_WHERE },  // Include routes to check if domain has active routes
                  acmeCredential: { select: { id: true, provider: true } }
                }
              },
              entryPoints: true  // Include entry points to determine child's internal port
            }
          },
          config: true,
          entryPoints: true,
          parent: { select: { containerName: true } },  // branded error pages: the Master's errors container
        }
      }),
      prisma.appSettings.findUnique({ where: { id: 'default' } }),
      prisma.middlewarePreset.findMany({ select: { name: true, config: true } }),
      // Split-DNS S3: zones resolved internally → lan-only routers (stale list on Technitium error, never fail open)
      localZoneNames({ staleOnError: true })
    ]);

    // The hub credential (any provider since L2) when DNS-01 is configured; L3: credentials of the
    // domains issuing directly; lot 5: a terminating Dispatcher's env (broker identity, private CA).
    const credentials: CredentialContext = {
      globalSettings,
      ovhCredential: globalSettings?.acmeChallengeType === 'DNS' && globalSettings?.acmeCredentialId
        ? await prisma.dnsCredential.findUnique({ where: { id: globalSettings.acmeCredentialId } }) : null,
      extraCredentials: instance ? await loadExtraCredentials(instance) : [],
      dispatcherEnv: instance ? await dispatcherEnv(instance) : [],
    };

    if (!instance) {
      throw new Error('Instance not found');
    }

    // Generate static config
    const staticConfig = generateStaticConfig(instance, globalSettings);

    // Generate dynamic config
    const middlewarePresets = Object.fromEntries(presetRows.map(r => [r.name, r.config as Record<string, unknown>]));
    const lanOnly = lanOnlyPolicy(globalSettings, localZones);
    const dynamicConfig = await finishDynamicConfig(generateDynamicConfig(instance, { globalSettings, middlewarePresets, lanOnly }), instance, globalSettings); // lot 2 files mode, lot 5 Dispatcher TLS

    return { instance, staticConfig, dynamicConfig, credentials };
  }

  /** Build AND persist: writes traefik.yml + dynamic files, bumps TraefikConfig.version (Traefik hot-reloads). */
  async generateConfig(instanceId: string): Promise<{ staticConfig: TraefikStaticConfig; dynamicConfig: TraefikDynamicConfig }> {
    const { staticConfig, dynamicConfig } = await this.generateWithCredentials(instanceId);
    return { staticConfig, dynamicConfig };
  }

  /** generateConfig + the credential context the build loaded — for the container created right after, never shared. */
  private async generateWithCredentials(instanceId: string) {
    const { instance, staticConfig, dynamicConfig, credentials } = await this.buildConfigs(instanceId);

    // Save configs
    const configPath = path.join(this.configBasePath, instance.containerName);
    await fs.mkdir(configPath, { recursive: true });

    try {
      // B4: write only on change so the file's mtime means "static content changed"
      // (the legacy drift fallback compares it with the container's StartedAt).
      const staticPath = path.join(configPath, 'traefik.yml');
      const nextStatic = yaml.dump(staticConfig);
      const current = await fs.readFile(staticPath, 'utf-8').catch(() => null);
      if (current !== nextStatic) await fs.writeFile(staticPath, nextStatic);
    } catch (err) {
      throw new Error(`Failed to write traefik.yml for ${instance.name}: ${(err as Error).message}`);
    }

    try {
      if (instance.role === 'MASTER') {
        // FEAT-CUSTOMCFG: directory mode. CentralDispatch owns generated.yml and
        // custom.yml; Traefik merges every *.yml in the folder and hot-reloads.
        const dynDir = path.join(configPath, 'dynamic');
        await fs.mkdir(dynDir, { recursive: true });
        await syncOrRequestMasterTls(dynDir, credentials.globalSettings); // lot 2: tls.yml BEFORE routers lose their resolver — lot CM: written by the cert-manager
        await writeIfChanged(path.join(dynDir, 'generated.yml'), yaml.dump(dynamicConfig)); // only on change: no needless reload

        const customPath = path.join(dynDir, 'custom.yml');
        const raw = (instance.customConfig || '').trim();
        if (raw) {
          const check = validateCustomDynamicConfig(raw);
          // A broken/out-of-shape YAML must NEVER be written — the Master would
          // fall on reload. Abort generation with a clear error instead.
          if (!check.ok) throw new Error(`Invalid customConfig: ${check.error}`);
          // Defense-in-depth observability: an override is legitimate but must be
          // visible. Log (never block) which generated entries custom.yml shadows.
          const overrides = detectCustomConfigCollisions(check.doc, dynamicConfig as unknown as Record<string, unknown>);
          if (overrides.length > 0) {
            console.warn(`[CustomConfig] ${instance.name}: custom.yml overrides ${overrides.length} generated ${overrides.length > 1 ? 'entries' : 'entry'}: ${overrides.map(o => `${o.type} ${o.name}`).join(', ')}`);
          }
          await fs.writeFile(customPath, raw);
        } else {
          await fs.rm(customPath, { force: true }); // empty → drop any stale custom.yml
        }
      } else {
        const prune = await syncDispatcherCertFiles(instance); // lot 5: its /certs BEFORE dynamic.yml points at them
        await writeIfChanged(path.join(configPath, 'dynamic.yml'), yaml.dump(dynamicConfig));
        await prune();
      }
    } catch (err) {
      throw new Error(`Failed to write dynamic config for ${instance.name}: ${(err as Error).message}`);
    }

    // Update config in database
    await prisma.traefikConfig.update({
      where: { instanceId },
      data: {
        staticConfig: staticConfig as unknown as Prisma.InputJsonObject,
        dynamicConfig: dynamicConfig as unknown as Prisma.InputJsonObject,
        version: { increment: 1 }
      }
    });

    return { staticConfig: staticConfig as unknown as TraefikStaticConfig, dynamicConfig: dynamicConfig as unknown as TraefikDynamicConfig, credentials };
  }

  /** Wrapper that generates config and discards the return value (for callbacks expecting Promise<void>) */
  private async _generateConfigVoid(instanceId: string): Promise<void> {
    await this.generateConfig(instanceId);
  }

  /** Generate, and hand the build's own credential context to the container step (containerManager / containerLifecycle). */
  private async generateForContainer(instanceId: string): Promise<CredentialContext> {
    return (await this.generateWithCredentials(instanceId)).credentials;
  }

  // --- Container Management ---

  async deployInstance(instanceId: string): ReturnType<typeof deployInstance> {
    return deployInstance(instanceId, this.generateForContainer.bind(this));
  }

  /** The compose preview of a build: its own credential context (secrets never written — composeGenerator). */
  async generateDockerCompose(instance: InstanceForDeploy, configPath: string, credentials: CredentialContext): Promise<DockerComposeStructure> {
    return generateDockerCompose(instance, configPath, credentials);
  }

  // --- Container Lifecycle ---

  async stopInstance(instanceId: string): ReturnType<typeof stopInstance> {
    return stopInstance(instanceId);
  }

  async removeInstanceContainer(containerName: string): ReturnType<typeof removeInstanceContainer> {
    return removeInstanceContainer(containerName);
  }

  // A2-NETLIFE: on delete, detach the Master and remove the dispatcher's cd-ctrl.
  async teardownInstanceNetwork(instance: LifecycleInstance): ReturnType<typeof teardownInstanceNetwork> {
    return teardownInstanceNetwork(instance);
  }

  async startInstance(instanceId: string): ReturnType<typeof startInstance> {
    return startInstance(instanceId);
  }

  async getInstanceStatus(instanceId: string): ReturnType<typeof getInstanceStatus> {
    return getInstanceStatus(instanceId);
  }

  async updateInstance(instanceId: string): ReturnType<typeof updateInstance> {
    return updateInstance(instanceId, this.generateForContainer.bind(this), (instance, configPath, credentials) => createContainer(instance, configPath, credentials));
  }

  async getTraefikVersion(instanceId: string): ReturnType<typeof getTraefikVersion> {
    return getTraefikVersion(instanceId);
  }

  // --- Logs ---

  async getContainerLogs(instanceId: string, options?: Record<string, unknown>): ReturnType<typeof getContainerLogs> {
    return getContainerLogs(instanceId, options);
  }

  async streamContainerLogs(
    instanceId: string,
    onData: (data: { type: string; message: string; timestamp: string }) => void,
    onError: (error: Error) => void,
    onEnd: () => void
  ): ReturnType<typeof streamContainerLogs> {
    return streamContainerLogs(instanceId, onData, onError, onEnd);
  }

  // --- Config Apply ---

  async autoApplyConfig(instanceId: string): ReturnType<typeof autoApplyConfig> {
    return autoApplyConfig(instanceId, this._generateConfigVoid.bind(this));
  }

  async autoApplyAllDirty(): ReturnType<typeof autoApplyAllDirty> {
    return autoApplyAllDirty(this._generateConfigVoid.bind(this));
  }

  async getDockerRoutes(containerName: string): ReturnType<typeof getDockerRoutes> {
    return getDockerRoutes(containerName);
  }

  async syncDockerBackends(containerName: string): ReturnType<typeof syncDockerBackends> {
    return syncDockerBackends(containerName);
  }

  // Note: WAF directives are now handled by the WAF container (NGINX + ModSecurity)
  // See backend/src/services/wafService.js for WAF container management
}

export default new TraefikService();
