// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The « ‹master›-errors » container: serves the branded error page (errorPages/errorServer.ts)
 * for a Master and its internal dispatchers. Created by CentralDispatch like its Traefik
 * instances (same docker access — nothing new on the socket proxy), from a spec fixed here:
 *  - the API's OWN image (no extra image), a fixed entrypoint, no port published, no secret;
 *  - read-only root filesystem, every capability dropped, no-new-privileges, non-root, bounded;
 *  - networks: an app-owned cd-err-* shared with the Master only, plus the cd-ctrl-* of the
 *    Master's dispatchers (they need it for their own catch-all) — never a cd-ext-* network.
 * Idempotent: kept when its spec label matches, replaced in place otherwise (never duplicated).
 */
import { createHash } from 'crypto';
import os from 'os';
import { existsSync } from 'fs';
import type Docker from 'dockerode';
import prisma from '../../config/database.js';
import {
  docker, findContainerByName, ensureControlNetwork, connectContainerToNetwork,
  disconnectContainerFromNetwork, removeNetworkIfExists, controlNetworkName,
} from './dockerClient.js';
import { errorPagesContainerName } from './errorPagesConfig.js';

const SPEC_LABEL = 'centraldispatch.errorpages.spec';

/** The network the Master and its error-page container share (app-owned, like cd-ctrl-*). */
export const errorNetworkName = (masterContainerName: string) => `cd-err-${masterContainerName.replace(/^traefik-/, '')}`;

/** PURE — the container spec, from the Master's name and the API's own image only. */
export function buildErrorPagesSpec(masterContainerName: string, image: string, entrypoint: string[]): Docker.ContainerCreateOptions {
  const spec: Docker.ContainerCreateOptions = {
    name: errorPagesContainerName(masterContainerName), Image: image, Entrypoint: entrypoint, Cmd: [], WorkingDir: '/app',
    User: '65534:65534', Env: ['NODE_ENV=production'], Healthcheck: { Test: ['NONE'] },
    Labels: { 'centraldispatch.errorpages': masterContainerName },
    HostConfig: {
      NetworkMode: errorNetworkName(masterContainerName), ReadonlyRootfs: true, CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges:true'],
      Tmpfs: { '/tmp': 'rw,noexec,nosuid,size=16m' }, RestartPolicy: { Name: 'unless-stopped' }, Memory: 128 * 1024 * 1024, PidsLimit: 64,
      LogConfig: { Type: 'json-file', Config: { 'max-size': '5m', 'max-file': '2' } },
    },
  };
  return { ...spec, Labels: { ...spec.Labels, [SPEC_LABEL]: createHash('sha256').update(JSON.stringify(spec)).digest('hex').slice(0, 16) } };
}

async function selfImage(client: Docker): Promise<string | null> {
  const me = await client.getContainer(os.hostname()).inspect().catch(() => null);
  return me?.Image ?? null;
}

const entrypoint = () => (existsSync('/app/dist/errorPages/errorServer.js') ? ['node', 'dist/errorPages/errorServer.js'] : ['npx', 'tsx', 'src/errorPages/errorServer.ts']);

/**
 * Bring a Master's error-page container up (create / adopt / start) and wire its networks. Never
 * throws: a failure leaves the bare Traefik errors, it must not block a deploy or a config apply.
 */
export async function ensureErrorPages(master: { id: string; containerName: string }, client: Docker = docker): Promise<void> {
  try {
    if (!(await findContainerByName(master.containerName, { client }))) return; // Master not deployed yet: done at its deploy
    const image = await selfImage(client);
    if (!image) return; // the API is not in a container it can inspect (tests, bare metal)
    const net = errorNetworkName(master.containerName);
    await ensureControlNetwork(net);
    await connectContainerToNetwork(net, master.containerName); // hot, idempotent — the Master is never recreated here
    const spec = buildErrorPagesSpec(master.containerName, image, entrypoint());
    const found = await findContainerByName(spec.name!, { client });
    if (found && found.Labels?.[SPEC_LABEL] !== spec.Labels![SPEC_LABEL]) await client.getContainer(found.Id).remove({ force: true });
    if (!found || found.Labels?.[SPEC_LABEL] !== spec.Labels![SPEC_LABEL]) await (await client.createContainer(spec)).start();
    else if (found.State !== 'running') await client.getContainer(found.Id).start();
    const children = await prisma.traefikInstance.findMany({ where: { parentId: master.id }, select: { containerName: true } });
    // a dispatcher not deployed yet has no cd-ctrl: attached at its own deploy (attachErrorPagesToDispatcher)
    for (const c of children) await connectContainerToNetwork(controlNetworkName(c.containerName), spec.name!, { allowMissing: true });
  } catch (e) {
    console.error(`[ErrorPages] ${master.containerName}: error-page container not ensured:`, (e as Error).message);
  }
}

/** A new/redeployed internal dispatcher: put its Master's error-page container on its cd-ctrl. */
export async function attachErrorPagesToDispatcher(dispatcherContainerName: string, masterContainerName: string): Promise<void> {
  await connectContainerToNetwork(controlNetworkName(dispatcherContainerName), errorPagesContainerName(masterContainerName))
    .catch((e) => console.error('[ErrorPages] not attached to the dispatcher network:', (e as Error).message));
}

/** Master deleted: its error-page container and its cd-err network go too. */
export async function removeErrorPages(masterContainerName: string, client: Docker = docker): Promise<void> {
  const found = await findContainerByName(errorPagesContainerName(masterContainerName), { client });
  if (found) await client.getContainer(found.Id).remove({ force: true });
  await disconnectContainerFromNetwork(errorNetworkName(masterContainerName), masterContainerName);
  await removeNetworkIfExists(errorNetworkName(masterContainerName));
}
