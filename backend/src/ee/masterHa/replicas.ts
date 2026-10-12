// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Master HA — the replicas r2…rN: a CLONE of the Master container (replica 1) minus its host
 * ports — same image, environment, user, capabilities, labels (drift fingerprints included) and
 * the SAME bind mounts: one traefik.yml, one dynamic directory, one /certs (C4: Master side only)
 * for every replica → a single config, hot-reloaded by all, nothing written twice. A replica joins
 * every network the Master is on (edge, cd-ctrl-* of the dispatchers, cd-err, cd-acme), so it
 * routes and brands errors exactly like the Master. Cloned from the Master's CURRENT spec: after a
 * Master recreate, the rolling update re-clones each replica.
 */
import type Docker from 'dockerode';
import { docker, findContainerByName, connectContainerToNetwork } from '../../services/traefik/dockerClient.js';
import { edgeNetworkName, replicaNames, isReplicaOf } from './haTopology.js';

export async function cloneReplica(master: string, name: string, client: Docker = docker): Promise<void> {
  const primary = await findContainerByName(master, { client });
  if (!primary) throw new Error(`${master} is not deployed`);
  const spec = await client.getContainer(primary.Id).inspect();
  const host = spec.HostConfig ?? {};
  await client.createContainer({
    name, Image: spec.Config.Image, Env: spec.Config.Env, User: spec.Config.User, Entrypoint: spec.Config.Entrypoint ?? undefined, Cmd: spec.Config.Cmd ?? undefined,
    Labels: { ...spec.Config.Labels, 'centraldispatch.ha.replicaOf': master },
    ExposedPorts: spec.Config.ExposedPorts,
    HostConfig: {
      Binds: host.Binds, CapAdd: host.CapAdd, CapDrop: host.CapDrop, RestartPolicy: host.RestartPolicy, SecurityOpt: host.SecurityOpt,
      NetworkMode: edgeNetworkName(master), // no PortBindings: only the edge binds host ports
    },
  });
  for (const net of Object.keys(spec.NetworkSettings?.Networks ?? {})) {
    if (net !== edgeNetworkName(master)) await connectContainerToNetwork(net, name, { allowMissing: true });
  }
  await client.getContainer(name).start();
}

/** Lot C4: removed only when it IS a replica CD made (its label) — never an unrelated container with that name. */
export async function removeReplica(name: string, client: Docker = docker, master?: string): Promise<void> {
  const found = await findContainerByName(name, { client });
  const of = found?.Labels?.['centraldispatch.ha.replicaOf'];
  if (found && of && (!master || of === master)) await client.getContainer(found.Id).remove({ force: true });
}

/** Replicas r2…rN present (missing ones cloned) and none beyond N; the Master itself on the edge network. */
export async function ensureReplicas(master: string, n: number, client: Docker = docker): Promise<string[]> {
  const wanted = replicaNames(master, n);
  await connectContainerToNetwork(edgeNetworkName(master), master);
  for (const name of wanted.slice(1)) if (!(await findContainerByName(name, { client }))) await cloneReplica(master, name, client);
  const all = await client.listContainers({ all: true, filters: { name: [master] } });
  for (const c of all) {
    const name = c.Names[0]?.replace(/^\//, '') ?? '';
    if (name !== master && isReplicaOf(master, name) && c.Labels?.['centraldispatch.ha.replicaOf'] === master && !wanted.includes(name)) await removeReplica(name, client, master);
  }
  return wanted;
}

/** Every replica container of a Master that exists (for network attach / teardown). */
export async function existingReplicas(master: string, client: Docker = docker): Promise<string[]> {
  const all = await client.listContainers({ all: true, filters: { name: [master] } });
  return all.filter((c) => c.Labels?.['centraldispatch.ha.replicaOf'] === master) // lot C4: by identity, not by name alone
    .map((c) => c.Names[0]?.replace(/^\//, '') ?? '').filter((name) => name !== master && isReplicaOf(master, name));
}

/** A replica's address on the edge network (after a recreate it changes). */
export async function edgeIp(master: string, name: string, client: Docker = docker): Promise<string | null> {
  const info = await client.getContainer(name).inspect().catch(() => null);
  return info?.NetworkSettings?.Networks?.[edgeNetworkName(master)]?.IPAddress || null;
}

/** Does the replica ITSELF answer /ping (Traefik's ping, inside the container)? */
export async function pingsInside(name: string, client: Docker = docker): Promise<boolean> {
  try {
    const exec = await client.getContainer(name).exec({ Cmd: ['wget', '-qO-', 'http://127.0.0.1:8080/ping'], AttachStdout: true, AttachStderr: true });
    const stream = await exec.start({});
    const out = await new Promise<string>((resolve) => { let s = ''; stream.on('data', (d: Buffer) => { s += d.toString(); }); stream.on('end', () => resolve(s)); setTimeout(() => resolve(s), 3_000); });
    return out.includes('OK');
  } catch { return false; }
}
