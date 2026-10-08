// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Signals the running VPN node (SIGHUP: CONTAINERS + POST on the socket proxy). Creating, starting
 * and stopping the stack is vpnStack.ts, driven by the « VPN service » setting — never this file.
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

/** Apply a new config to a RUNNING node (HUP: no tunnel drop). A stopped node stays stopped (the setting decides). */
export async function applyConfig(client: Docker = defaultClient): Promise<ContainerState> {
  const state = await containerState(client);
  if (state === 'running') await client.getContainer(VPN_CONTAINER).kill({ signal: 'HUP' });
  return state;
}
