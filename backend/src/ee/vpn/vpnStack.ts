// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lifecycle of the VPN stack — the Nebula node and the phase-2 relay, driven from Settings. Containment lot E1: both are
 * DECLARED in the compose file (profile `vpn`, `docker compose --profile vpn create vpn vpn-enroll`: created, never
 * started by compose) — the API no longer creates any container with the host network, NET_ADMIN or a device, so the
 * Docker guard can refuse those to everyone. Through the socket proxy the API only STARTS them (after writing the node
 * files — a config-less node crash-loops), STOPS them, signals the node (vpnContainer.ts) and reads their state; it never
 * creates, adopts nor removes a container. Containers created by an older version (CD's spec label, no compose project)
 * keep working the same way until the deployment gesture replaces them (remove them, then the `create` above).
 */
import type Docker from 'dockerode';
import { docker as defaultClient, findContainerByName } from '../../services/traefik/dockerClient.js';
import { VPN_CONTAINER, VPN_ENROLL_CONTAINER } from './vpnConstants.js';
import type { ContainerState } from './vpnContainer.js';

export class StackError extends Error {
  constructor(public code: 'NOT_DECLARED' | 'DOCKER', message: string) { super(message); }
}

/** The deployment gesture that declares the stack (shown in Settings when it is missing). */
export const DECLARE_COMMAND = 'docker compose --profile vpn create vpn vpn-enroll';
const LEGACY_SPEC_LABEL = 'centraldispatch.vpn.spec'; // set by the versions that created the stack themselves
const COMPOSE_PROJECT_LABEL = 'com.docker.compose.project';
const NAMES = [VPN_CONTAINER, VPN_ENROLL_CONTAINER]; // node first: the relay binds on its address

/** Start both declared containers — the node files must already be written (vpnService), or Nebula crash-loops. */
export async function stackUp(client: Docker = defaultClient): Promise<void> {
  try {
    const found = await Promise.all(NAMES.map((n) => findContainerByName(n, { client })));
    const missing = NAMES.filter((_, i) => !found[i]);
    if (missing.length) {
      throw new StackError('NOT_DECLARED', `${missing.join(' and ')} not found — the VPN stack is declared in the compose file: run \`${DECLARE_COMMAND}\` on the CentralDispatch host, then start the VPN service again`);
    }
    for (const c of found) if (c!.State !== 'running') await client.getContainer(c!.Id).start();
  } catch (e) {
    if (e instanceof StackError) throw e;
    throw new StackError('DOCKER', (e as Error).message);
  }
}

/** Stop both containers (only these names) — they stay declared, ready for the next start. */
export async function stackDown(client: Docker = defaultClient): Promise<void> {
  for (const name of [...NAMES].reverse()) {
    const found = await findContainerByName(name, { client });
    if (found?.State === 'running') await client.getContainer(found.Id).stop({ t: 10 });
  }
}

/** `legacy`: a container still created by an older version — working, to be replaced by the compose one at the next deployment. */
export async function stackState(client: Docker = defaultClient): Promise<{ node: ContainerState; relay: ContainerState; legacy: boolean }> {
  const [node, relay] = await Promise.all(NAMES.map((n) => findContainerByName(n, { client }).catch(() => null)));
  const state = (c: Docker.ContainerInfo | null): ContainerState => (!c ? 'absent' : c.State === 'running' ? 'running' : 'stopped');
  const legacy = [node, relay].some((c) => !!c?.Labels?.[LEGACY_SPEC_LABEL] && !c.Labels?.[COMPOSE_PROJECT_LABEL]);
  return { node: state(node), relay: state(relay), legacy };
}
