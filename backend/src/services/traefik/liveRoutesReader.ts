// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Post-apply verification: read back the routers/services Traefik ACTUALLY serves
 * (wget against the container's own API) and sync discovered backends. Extracted from
 * configApplier (Q1); same reads, same output.
 */
import prisma from '../../config/database.js';
import type Docker from 'dockerode';
import { docker, findContainerByName } from './dockerClient.js';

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
 * Get Docker-discovered routes from Traefik API.
 * Queries the Traefik container's API to get routes from the Docker provider.
 * @param containerName - The Traefik container name
 * @returns Array of Docker-discovered routes
 */
export async function getDockerRoutes(containerName: string): Promise<DockerRoute[]> {
  try {
    const info = await findContainerByName(containerName, { client: docker });

    if (!info) {
      throw new Error('Container not deployed');
    }

    const container: Docker.Container = docker.getContainer(info.Id);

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
  const info = await findContainerByName(containerName, { client: docker });
  if (!info) throw new Error('Container not deployed');
  const container: Docker.Container = docker.getContainer(info.Id);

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
