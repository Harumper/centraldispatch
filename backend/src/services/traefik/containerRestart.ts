// SPDX-License-Identifier: AGPL-3.0-or-later
/** Restart the Docker container of an instance (docker restart: stop + start, same container). */
import { docker, findContainerByName } from './dockerClient.js';
import prisma from '../../config/database.js';

export async function restartInstance(instanceId: string): Promise<{ success: true }> {
  const instance = await prisma.traefikInstance.findUnique({ where: { id: instanceId }, select: { containerName: true } });
  if (!instance) throw new Error('Instance not found');
  // Exact-name match (Docker's name filter is a substring match); a stopped container is restarted too.
  const info = await findContainerByName(instance.containerName, { client: docker });
  if (!info) throw new Error('Container not found, deploy first');
  await docker.getContainer(info.Id).restart();
  return { success: true };
}
