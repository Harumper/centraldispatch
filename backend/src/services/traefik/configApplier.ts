/**
 * Config Applier
 * Handles auto-applying Traefik configuration after modifications,
 * batch-applying dirty instances, and querying Docker-discovered routes.
 */

import Docker from 'dockerode';
import prisma from '../../config/database.js';
import { docker } from './dockerClient.js';
import { logError } from '../errorLogService.js';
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

/** A Docker-discovered route from Traefik API */
interface DockerRoute {
  name: string;
  rule: string;
  service: string;
  entryPoints: string[];
  status: string;
  tls: boolean;
  priority: number;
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
  let instance: { id: string; name: string; status: string; containerName: string; parentId: string | null } | null = null;
  try {
    // Check if instance exists and is deployed
    instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId },
      select: { id: true, name: true, status: true, containerName: true, parentId: true }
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

/**
 * Get Docker-discovered routes from Traefik API.
 * Queries the Traefik container's API to get routes from the Docker provider.
 * @param containerName - The Traefik container name
 * @returns Array of Docker-discovered routes
 */
export async function getDockerRoutes(containerName: string): Promise<DockerRoute[]> {
  try {
    const containers = await docker.listContainers({
      all: true,
      filters: { name: [containerName] }
    });

    if (containers.length === 0) {
      throw new Error('Container not deployed');
    }

    const container: Docker.Container = docker.getContainer(containers[0].Id);

    // NOTE: container.exec is Dockerode API, NOT child_process
    const dockerExec = await container.exec({
      Cmd: ['wget', '-qO-', 'http://localhost:8080/api/http/routers'],
      AttachStdout: true,
      AttachStderr: true
    });

    const stream = await dockerExec.start({ hijack: true, stdin: false });

    return new Promise<DockerRoute[]>((resolve, reject) => {
      let data: string = '';

      stream.on('data', (chunk: Buffer) => {
        // Docker stream has 8-byte header per chunk
        if (chunk.length > 8) {
          data += chunk.slice(8).toString('utf8');
        }
      });

      stream.on('end', () => {
        try {
          // Parse JSON response
          interface TraefikRouterApiResponse {
            name: string;
            rule: string;
            service: string;
            entryPoints?: string[];
            status: string;
            tls?: Record<string, unknown>;
            priority: number;
            provider: string;
          }

          const routers: TraefikRouterApiResponse[] = JSON.parse(data);

          // Filter for Docker provider routes only
          const dockerRoutes: DockerRoute[] = routers
            .filter((router: TraefikRouterApiResponse) => router.provider === 'docker')
            .map((router: TraefikRouterApiResponse) => ({
              name: router.name as string,
              rule: router.rule as string,
              service: router.service as string,
              entryPoints: (router.entryPoints || []) as string[],
              status: router.status as string,
              tls: router.tls ? true : false,
              priority: router.priority as number
            }));

          resolve(dockerRoutes);
        } catch (parseError: unknown) {
          console.error('[getDockerRoutes] Parse error:', parseError, 'Data:', data);
          resolve([]);
        }
      });

      stream.on('error', (err: Error) => {
        reject(err);
      });

      // Timeout after 5 seconds
      setTimeout(() => {
        resolve([]);
      }, 5000);
    });
  } catch (error: unknown) {
    console.error('[getDockerRoutes] Error:', error);
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to get Docker routes: ${message}`);
  }
}

/**
 * Query Traefik's API for all services (docker provider) and upsert matching
 * Backend entities in the DB. Returns the list of upserted backends.
 */
export async function syncDockerBackends(containerName: string): Promise<Array<{ name: string; host: string; created: boolean }>> {
  const containers = await docker.listContainers({ all: true, filters: { name: [containerName] } });
  if (containers.length === 0) throw new Error('Container not deployed');
  const container: Docker.Container = docker.getContainer(containers[0].Id);

  const dockerExec = await container.exec({
    Cmd: ['wget', '-qO-', 'http://localhost:8080/api/http/services'],
    AttachStdout: true,
    AttachStderr: true
  });
  const stream = await dockerExec.start({ hijack: true, stdin: false });

  const raw = await new Promise<string>((resolve, reject) => {
    let data = '';
    stream.on('data', (chunk: Buffer) => {
      if (chunk.length > 8) data += chunk.slice(8).toString('utf8');
    });
    stream.on('end', () => resolve(data));
    stream.on('error', reject);
    setTimeout(() => resolve(data), 5000);
  });

  interface TraefikServiceApi {
    name: string;
    provider: string;
    loadBalancer?: { servers?: Array<{ url?: string }> };
  }

  let services: TraefikServiceApi[] = [];
  try {
    services = JSON.parse(raw);
  } catch {
    return [];
  }

  const seen = new Set<string>();
  const out: Array<{ name: string; host: string; created: boolean }> = [];

  for (const svc of services.filter((s) => s.provider === 'docker')) {
    for (const srv of svc.loadBalancer?.servers || []) {
      if (!srv.url) continue;
      let parsed: URL;
      try { parsed = new URL(srv.url); } catch { continue; }
      const host = parsed.hostname;
      if (!host || seen.has(host)) continue;
      seen.add(host);

      const existing = await prisma.backend.findUnique({ where: { host } });
      if (existing) {
        out.push({ name: existing.name, host, created: false });
      } else {
        const name = `auto-${host.replace(/[^a-zA-Z0-9-]/g, '-')}`.slice(0, 60);
        const created = await prisma.backend.create({
          data: {
            name,
            host,
            description: `Auto-discovered from Docker via Traefik ${containerName}`,
            tags: ['auto-discovered', 'docker']
          }
        }).catch(() => null);
        if (created) out.push({ name: created.name, host, created: true });
      }
    }
  }

  return out;
}
