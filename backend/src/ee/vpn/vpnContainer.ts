// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * The Nebula container is declared in the compose file (profile "vpn"); the API only
 * signals it — SIGHUP to reload (CONTAINERS + POST on the socket proxy), or start it
 * when it gave up while no config existed yet.
 */
import { docker as defaultClient, findContainerByName } from '../../services/traefik/dockerClient.js';
import type Docker from 'dockerode';
import { VPN_CONTAINER } from './vpnConstants.js';

export type ContainerState = 'running' | 'stopped' | 'absent';

export async function containerState(client: Docker = defaultClient): Promise<ContainerState> {
  const info = await findContainerByName(VPN_CONTAINER, { client });
  if (!info) return 'absent';
  return info.State === 'running' ? 'running' : 'stopped';
}

/** Apply a new config: HUP when running (no tunnel drop), restart otherwise. */
export async function applyConfig(client: Docker = defaultClient): Promise<ContainerState> {
  const state = await containerState(client);
  if (state === 'absent') return state;
  const container = client.getContainer(VPN_CONTAINER);
  if (state === 'running') await container.kill({ signal: 'HUP' });
  else await container.restart();
  return containerState(client);
}
