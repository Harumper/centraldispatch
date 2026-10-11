// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Étape 5 — the cross-host overlay. A standby Master must reach the Dispatchers by the SAME names
 * as the primary (its mirrored config says http://traefik-lab:80), so each Dispatcher (and its WAF)
 * also joins an encrypted Docker Swarm overlay of its own, `cd-xh-<dispatcher>` — next to its
 * cd-ctrl-* bridge, nothing recreated (no migration, no downtime), the per-Dispatcher isolation kept.
 * The primary's replicas join every one; the standby kit attaches the standby replicas to them.
 * Requirements (documented, checked here): both Docker daemons in one swarm (ports 2377/tcp,
 * 7946/tcp+udp, 4789/udp between hosts; three managers recommended for quorum). Without an active
 * swarm the reconcile reports it and changes nothing.
 */
import type Docker from 'dockerode';
import { docker } from '../../../services/traefik/dockerClient.js';
import { replicaNames } from '../haTopology.js';

export const xhNetworkName = (dispatcher: string) => `cd-xh-${dispatcher.replace(/^traefik-/, '')}`;

/** PURE — the overlay network spec (attachable so plain containers join, encrypted data plane). */
export function xhNetworkSpec(dispatcher: string): Docker.NetworkCreateOptions {
  return {
    Name: xhNetworkName(dispatcher), Driver: 'overlay', Attachable: true, CheckDuplicate: true,
    Options: { encrypted: 'true' },
    Labels: { 'traefik-manager.role': 'cross-host', 'traefik-manager.dispatcher': dispatcher },
  };
}

export async function swarmActive(client: Docker = docker): Promise<boolean> {
  const info = (await client.info().catch(() => null)) as { Swarm?: { LocalNodeState?: string; ControlAvailable?: boolean } } | null;
  return info?.Swarm?.LocalNodeState === 'active' && info.Swarm.ControlAvailable === true;
}

async function connect(client: Docker, network: string, container: string): Promise<boolean> {
  const c = await client.getContainer(container).inspect().catch(() => null);
  if (!c) return false;
  if ((c.NetworkSettings?.Networks ?? {})[network]) return true;
  await client.getNetwork(network).connect({ Container: container });
  return true;
}

export interface XhChild { containerName: string; wafEnabled?: boolean | null; wafContainerName?: string | null }

/** Ensure each Dispatcher's overlay and its members (Dispatcher, WAF, the primary's replicas). */
export async function ensureCrossHostNetworks(master: string, replicas: number, children: XhChild[], client: Docker = docker): Promise<{ networks: string[]; error?: string }> {
  if (!(await swarmActive(client))) return { networks: [], error: 'this Docker daemon is not a swarm manager: the cross-host overlay needs `docker swarm init` (and the standby host joined)' };
  const networks: string[] = [];
  for (const child of children) {
    const spec = xhNetworkSpec(child.containerName);
    if (!(await client.getNetwork(spec.Name).inspect().catch(() => null))) await client.createNetwork(spec);
    for (const member of [child.containerName, ...(child.wafEnabled && child.wafContainerName ? [child.wafContainerName] : []), ...replicaNames(master, replicas)]) {
      await connect(client, spec.Name, member);
    }
    networks.push(spec.Name);
  }
  return { networks };
}
