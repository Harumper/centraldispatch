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
import { CONFIG_BASE_PATH } from './traefik/dockerClient.js';
import { generateStaticConfig } from './traefik/staticConfigGenerator.js';
import { generateDynamicConfig, normalizeCertPath, parseServiceAddress } from './traefik/dynamicConfigGenerator.js';
import { deployInstance, generateDockerCompose, createContainer } from './traefik/containerManager.js';
import { stopInstance, startInstance, getInstanceStatus, updateInstance, getTraefikVersion } from './traefik/containerLifecycle.js';
import { getContainerLogs, streamContainerLogs } from './traefik/logsService.js';
import { autoApplyConfig, autoApplyAllDirty, getDockerRoutes } from './traefik/configApplier.js';
import type { TraefikStaticConfig, TraefikDynamicConfig } from '../types/index.js';

interface CredentialContext {
  globalSettings: any;
  ovhCredential: any;
}

class TraefikService {
  configBasePath: string;
  private _globalSettings: any;
  private _ovhCredential: any;

  constructor() {
    // Paths now come from dockerClient.js, but keep references for generateConfig
    this.configBasePath = CONFIG_BASE_PATH;
    this._globalSettings = null;
    this._ovhCredential = null;
  }

  async generateConfig(instanceId: string): Promise<{ staticConfig: TraefikStaticConfig; dynamicConfig: TraefikDynamicConfig }> {
    // Fetch instance and global settings in parallel
    const [instance, globalSettings] = await Promise.all([
      prisma.traefikInstance.findUnique({
        where: { id: instanceId },
        include: {
          domains: {
            include: {
              routes: {
                where: { enabled: true },
                include: {
                  service: {
                    include: {
                      backends: true
                    }
                  }
                }
              },
              records: { where: { traefikEnabled: true } },
              localCertificate: true
            }
          },
          children: {
            include: {
              domains: {
                include: {
                  routes: { where: { enabled: true } }  // Include routes to check if domain has active routes
                }
              },
              entryPoints: true  // Include entry points to determine child's internal port
            }
          },
          config: true,
          entryPoints: true
        }
      }),
      prisma.appSettings.findUnique({ where: { id: 'default' } })
    ]);

    // Store global settings for use in container operations
    this._globalSettings = globalSettings;

    // Load OVH credentials if DNS challenge with OVH is configured
    if (globalSettings?.acmeChallengeType === 'DNS' &&
        globalSettings?.dnsProvider === 'OVH' &&
        globalSettings?.ovhCredentialId) {
      this._ovhCredential = await prisma.ovhCredential.findUnique({
        where: { id: globalSettings.ovhCredentialId }
      });
    } else {
      this._ovhCredential = null;
    }

    if (!instance) {
      throw new Error('Instance not found');
    }

    // Generate static config
    const staticConfig = generateStaticConfig(instance, globalSettings);

    // Generate dynamic config
    const dynamicConfig = generateDynamicConfig(instance, { globalSettings });

    // Save configs
    const configPath = path.join(this.configBasePath, instance.containerName);
    await fs.mkdir(configPath, { recursive: true });

    await fs.writeFile(
      path.join(configPath, 'traefik.yml'),
      yaml.dump(staticConfig)
    );

    await fs.writeFile(
      path.join(configPath, 'dynamic.yml'),
      yaml.dump(dynamicConfig)
    );

    // Update config in database
    await prisma.traefikConfig.update({
      where: { instanceId },
      data: {
        staticConfig,
        dynamicConfig,
        version: { increment: 1 }
      }
    });

    return { staticConfig, dynamicConfig };
  }

  // --- Helper proxies (for backward compat if called directly) ---

  normalizeCertPath(certPath: string): string {
    return normalizeCertPath(certPath);
  }

  parseServiceAddress(serviceUrl: string, protocol?: string): { url: string } {
    return parseServiceAddress(serviceUrl, protocol);
  }

  // --- Container Management ---

  async deployInstance(instanceId: string): Promise<any> {
    return deployInstance(
      instanceId,
      this.generateConfig.bind(this),
      () => ({ globalSettings: this._globalSettings, ovhCredential: this._ovhCredential })
    );
  }

  generateDockerCompose(instance: any, configPath: string): any {
    const credentialContext: CredentialContext = {
      globalSettings: this._globalSettings,
      ovhCredential: this._ovhCredential
    };
    return generateDockerCompose(instance, configPath, credentialContext);
  }

  async createContainer(instance: any, configPath: string): Promise<any> {
    const credentialContext: CredentialContext = {
      globalSettings: this._globalSettings,
      ovhCredential: this._ovhCredential
    };
    return createContainer(instance, configPath, credentialContext);
  }

  // --- Container Lifecycle ---

  async stopInstance(instanceId: string): Promise<any> {
    return stopInstance(instanceId);
  }

  async startInstance(instanceId: string): Promise<any> {
    return startInstance(instanceId);
  }

  async getInstanceStatus(instanceId: string): Promise<any> {
    return getInstanceStatus(instanceId);
  }

  async updateInstance(instanceId: string): Promise<any> {
    return updateInstance(
      instanceId,
      this.generateConfig.bind(this),
      this.createContainer.bind(this)
    );
  }

  async getTraefikVersion(instanceId: string): Promise<any> {
    return getTraefikVersion(instanceId);
  }

  // --- Logs ---

  async getContainerLogs(instanceId: string, options?: Record<string, unknown>): Promise<any> {
    return getContainerLogs(instanceId, options);
  }

  async streamContainerLogs(
    instanceId: string,
    onData: (data: string) => void,
    onError: (error: Error) => void,
    onEnd: () => void
  ): Promise<any> {
    return streamContainerLogs(instanceId, onData, onError, onEnd);
  }

  // --- Config Apply ---

  async autoApplyConfig(instanceId: string): Promise<any> {
    return autoApplyConfig(instanceId, this.generateConfig.bind(this));
  }

  async autoApplyAllDirty(): Promise<any> {
    return autoApplyAllDirty(this.generateConfig.bind(this));
  }

  async getDockerRoutes(containerName: string): Promise<any> {
    return getDockerRoutes(containerName);
  }

  // Note: WAF directives are now handled by the WAF container (NGINX + ModSecurity)
  // See backend/src/services/wafService.js for WAF container management
}

export default new TraefikService();
