// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Version/image of the Traefik container an instance runs. Extracted from
 * containerLifecycle (Q1); same reads, same shape.
 */
import prisma from '../../config/database.js';
import type Docker from 'dockerode';
import { docker, findContainerByName } from './dockerClient.js';
import type { StaticDrift } from './staticDrift.js';
import { computeStaticDrift } from './driftCompute.js';

/** Traefik version info */
export interface TraefikVersionInfo {
  version: string | null;
  image?: string;
  imageId?: string;
  created?: string;
  status?: string;
  /** Networks the container is actually attached to (from inspect), not the vestigial dockerNetwork column. */
  networks?: string[];
  /** B4: is the running container's static config (traefik.yml, injected credential) behind the generated one? */
  staticConfig?: StaticDrift;
  error?: string;
}

/**
 * Get the Traefik version running in a container
 * @param instanceId - The instance ID
 * @returns { version, image?, imageId?, created?, status? }
 */
export async function getTraefikVersion(instanceId: string): Promise<TraefikVersionInfo> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId }
  });

  if (!instance) {
    throw new Error('Instance not found');
  }

  try {
    const containerInfo = await findContainerByName(instance.containerName, { client: docker });

    if (!containerInfo) {
      return { version: null, status: 'NOT_DEPLOYED', networks: [] };
    }

    const container: Docker.Container = docker.getContainer(containerInfo.Id);
    const inspect = await container.inspect();

    // Extract version from image tag
    const image: string = inspect.Config.Image;
    const imageInspect = await docker.getImage(image).inspect();

    // Get labels which often contain version info
    const labels: Record<string, string> = imageInspect.Config?.Labels || {};
    const version: string = labels['org.opencontainers.image.version'] ||
                    image.split(':')[1] ||
                    'unknown';

    return {
      version,
      image: inspect.Config.Image,
      imageId: inspect.Image,
      created: inspect.Created,
      status: containerInfo.State.toUpperCase(),
      networks: Object.keys(inspect.NetworkSettings?.Networks ?? {}),
      staticConfig: await computeStaticDrift(instance, inspect)
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return { version: null, error: message };
  }
}
