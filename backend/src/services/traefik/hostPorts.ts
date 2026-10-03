// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Host ports really taken on the Docker host, by EVERY running container (not only the
 * instances in our DB): a foreign container on 80/443 is caught before the bind is tried.
 * The instance being (re)deployed is excluded by its exact container name, so it never
 * conflicts with itself. Only port, protocol and container name leave this module.
 */
import type Docker from 'dockerode';
import prisma from '../../config/database.js';
import { docker } from './dockerClient.js';
import { portMappings, type PortBindingInstance } from './portBindings.js';

export interface HostPortUse {
  port: number;
  proto: 'tcp' | 'udp';
  container: string;
  /** Our instance owning that container, when it is one of ours. */
  instance: string | null;
}

/** Ports published by running containers (a Created/Exited container holds none). */
export async function listHostPorts(opts: { excludeContainer?: string; client?: Docker } = {}): Promise<HostPortUse[]> {
  const client = opts.client ?? docker;
  const containers = await client.listContainers({ all: false });
  const ours = new Map((await prisma.traefikInstance.findMany({ select: { name: true, containerName: true } })).map((i) => [i.containerName, i.name]));
  const seen = new Set<string>();
  const out: HostPortUse[] = [];
  for (const c of containers) {
    const name = (c.Names?.[0] ?? c.Id).replace(/^\//, '');
    if (name === opts.excludeContainer) continue;
    for (const p of c.Ports ?? []) {
      if (!p.PublicPort) continue;
      const proto = p.Type === 'udp' ? 'udp' : 'tcp';
      const key = `${p.PublicPort}/${proto}/${name}`; // IPv4 and IPv6 bindings of one port
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ port: p.PublicPort, proto, container: name, instance: ours.get(name) ?? null });
    }
  }
  return out.sort((a, b) => a.port - b.port || a.container.localeCompare(b.container));
}

/** Host ports `instance` would publish that another running container already holds. */
export async function findHostPortConflicts(
  instance: PortBindingInstance & { containerName: string },
  client?: Docker,
): Promise<HostPortUse[]> {
  const wanted = portMappings(instance);
  if (wanted.length === 0) return [];
  const taken = await listHostPorts({ excludeContainer: instance.containerName, client });
  return taken.filter((t) => wanted.some((w) => w.hostPort === t.port && w.proto === t.proto));
}

/** Readable 409: names the port and who holds it (one of our instances, or a foreign container). */
export function hostPortConflictBody(conflicts: HostPortUse[]) {
  const list = conflicts.map((c) => `${c.port}/${c.proto} (${c.instance ? `instance "${c.instance}"` : `container "${c.container}"`})`).join(', ');
  return {
    error: `Port already in use on this host: ${list}. Free it, or change this instance's ports, then deploy again.`,
    code: 'HOST_PORT_IN_USE',
    conflicts,
  };
}

/**
 * Deploy pre-check: the 409 body when a port is taken, else null. A Docker listing failure
 * never blocks the deploy (the bind error is still mapped to a readable 409 afterwards).
 */
export async function hostPortPrecheck(instance: PortBindingInstance & { containerName: string }): Promise<ReturnType<typeof hostPortConflictBody> | null> {
  try {
    const conflicts = await findHostPortConflicts(instance);
    return conflicts.length > 0 ? hostPortConflictBody(conflicts) : null;
  } catch (error) {
    console.warn('[HostPorts] Could not list host ports, deploying without the pre-check:', (error as Error).message);
    return null;
  }
}
