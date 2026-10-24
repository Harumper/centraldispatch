// SPDX-License-Identifier: AGPL-3.0-or-later
import net from 'node:net';
/**
 * Ports of a Traefik instance: ONE source for what the compose preview shows, what
 * Dockerode binds, and what an existing container is compared against before a deploy.
 *
 * Invariant: a host port is published to the SAME port inside the container, where the
 * static config makes Traefik listen (entry point `:port`, or `:httpPort` / `:httpsPort`
 * in the entry-point-less fallback). Publishing httpPort→80 while Traefik listened on
 * :httpPort left any non-standard port (8080/8443) unreachable.
 */

export interface PortBindingInstance {
  role: string;
  parentId: string | null;
  httpPort: number;
  httpsPort: number;
  dashboardPort: number | null;
  metricsPort: number | null;
  entryPoints?: Array<{ port: number; transport: string }>;
  /** Master HA (lot 3): the edge holds the public ports — the Master publishes only its metrics. */
  haFronted?: boolean;
}

export interface PortMapping { hostPort: number; containerPort: number; proto: 'tcp' | 'udp'; hostIp?: string }

type DockerBinding = { HostIp?: string; HostPort: string };
export interface DockerPortConfig {
  ExposedPorts: Record<string, Record<string, never>>;
  PortBindings: Record<string, DockerBinding[]>;
}

const DASHBOARD_PORT = 8080; // api.insecure (staticConfigGenerator)
const METRICS_PORT = 8082; // metrics entry point (staticConfigGenerator)

/**
 * Containment lot C — the metrics port (unauthenticated /metrics) binds ONE address, never every interface:
 * METRICS_BIND_IP (an IPv4; the address Prometheus scrapes, i.e. the metricsScrapeHost IP), default the host loopback.
 */
export function metricsBindIp(): string {
  const v = process.env.METRICS_BIND_IP?.trim();
  if (v && net.isIPv4(v)) return v;
  if (v) console.warn(`[Ports] METRICS_BIND_IP "${v}" is not an IPv4 — metrics bound to 127.0.0.1`);
  return '127.0.0.1';
}

/** Host-published mappings. Internal dispatchers publish only metrics (the Master reaches them over Docker). */
export function portMappings(i: PortBindingInstance): PortMapping[] {
  const out: PortMapping[] = [];
  const internal = i.role === 'DISPATCHER' && !!i.parentId;
  if (!internal && !i.haFronted) {
    if (i.entryPoints && i.entryPoints.length > 0) {
      for (const ep of i.entryPoints) out.push({ hostPort: ep.port, containerPort: ep.port, proto: ep.transport === 'UDP' ? 'udp' : 'tcp' });
    } else {
      out.push({ hostPort: i.httpPort, containerPort: i.httpPort, proto: 'tcp' }, { hostPort: i.httpsPort, containerPort: i.httpsPort, proto: 'tcp' });
    }
    // Dashboard (no auth): host loopback only, reached through an SSH tunnel.
    if (i.dashboardPort) out.push({ hostPort: i.dashboardPort, containerPort: DASHBOARD_PORT, proto: 'tcp', hostIp: '127.0.0.1' });
  }
  if (i.metricsPort) out.push({ hostPort: i.metricsPort, containerPort: METRICS_PORT, proto: 'tcp', hostIp: metricsBindIp() });
  return out;
}

/** docker-compose `ports:` lines (preview file). */
export function composePorts(i: PortBindingInstance): string[] {
  return portMappings(i).map((m) => `${m.hostIp ? `${m.hostIp}:` : ''}${m.hostPort}:${m.containerPort}${m.proto === 'udp' ? '/udp' : ''}`);
}

/** Dockerode ExposedPorts + HostConfig.PortBindings. An internal dispatcher exposes :80 to the Master, unpublished. */
export function dockerPortConfig(i: PortBindingInstance): DockerPortConfig {
  const ExposedPorts: DockerPortConfig['ExposedPorts'] = {};
  const PortBindings: DockerPortConfig['PortBindings'] = {};
  if (i.role === 'DISPATCHER' && !!i.parentId) ExposedPorts['80/tcp'] = {};
  for (const m of portMappings(i)) {
    const key = `${m.containerPort}/${m.proto}`;
    ExposedPorts[key] = {};
    PortBindings[key] = [m.hostIp ? { HostIp: m.hostIp, HostPort: String(m.hostPort) } : { HostPort: String(m.hostPort) }];
  }
  return { ExposedPorts, PortBindings };
}

function normalize(bindings: Record<string, DockerBinding[] | null> | null | undefined): string[] {
  const out: string[] = [];
  for (const [key, list] of Object.entries(bindings ?? {})) {
    for (const b of list ?? []) out.push(`${key}=${b.HostIp ?? ''}:${b.HostPort}`);
  }
  return out.sort();
}

/** Do an existing container's HostConfig.PortBindings equal what the DB now asks for? */
export function bindingsMatch(actual: Record<string, DockerBinding[] | null> | null | undefined, expected: DockerPortConfig['PortBindings']): boolean {
  const a = normalize(actual), e = normalize(expected);
  return a.length === e.length && a.every((v, idx) => v === e[idx]);
}

/**
 * Entry point rows for a parentless instance: `web` on httpPort, `websecure` on httpsPort.
 * Same shape as POST /entrypoints/defaults; the caller picks the resolver and forwarded
 * headers (creation keeps the exact static config of the former fallback).
 */
export function defaultEntryPointRows(
  i: { httpPort: number; httpsPort: number },
  opts: { certResolver: string | null; forwardedHeaders: boolean },
) {
  return [
    { name: 'web', port: i.httpPort, transport: 'TCP' as const, routingMode: 'HTTP' as const, forwardedHeaders: opts.forwardedHeaders, description: 'HTTP traffic' },
    { name: 'websecure', port: i.httpsPort, transport: 'TCP' as const, routingMode: 'HTTPS' as const, tlsEnabled: true, certResolver: opts.certResolver, forwardedHeaders: opts.forwardedHeaders, description: 'HTTPS traffic with TLS' },
  ];
}

/**
 * Entry points that FOLLOW the instance ports: `web` still on the previous httpPort and
 * `websecure` still on the previous httpsPort move with them. Without this, editing the
 * ports of an instance that has entry points changed the form but never the published
 * ports. An entry point the user moved elsewhere is left alone.
 */
export function followedEntryPointPorts(
  prev: { httpPort: number; httpsPort: number; entryPoints: Array<{ id: string; name: string; port: number }> },
  next: { httpPort?: number; httpsPort?: number },
): Array<{ id: string; port: number }> {
  const out: Array<{ id: string; port: number }> = [];
  const follow = (name: string, oldPort: number, newPort: number | undefined) => {
    if (newPort === undefined || newPort === oldPort) return;
    const ep = prev.entryPoints.find((e) => e.name === name && e.port === oldPort);
    if (ep) out.push({ id: ep.id, port: newPort });
  };
  follow('web', prev.httpPort, next.httpPort);
  follow('websecure', prev.httpsPort, next.httpsPort);
  return out;
}

export interface PortInUse { port: number; proto: 'tcp' | 'udp' }

/**
 * The host port a Docker bind failure names, or null for any other error. Docker words it
 * "Bind for 0.0.0.0:80 failed: port is already allocated" (another container) or
 * "listen tcp4 0.0.0.0:80: bind: address already in use" (a host process).
 */
export function parsePortInUse(message: string): PortInUse | null {
  const allocated = message.match(/Bind for \S*:(\d+) failed: port is already allocated/);
  if (allocated) return { port: Number(allocated[1]), proto: 'tcp' };
  const inUse = message.match(/listen (tcp|udp)\d? \S*:(\d+): bind: address already in use/);
  if (inUse) return { port: Number(inUse[2]), proto: inUse[1] as 'tcp' | 'udp' };
  return null;
}

/** Readable 409 body for a port already taken on the host. */
export function portInUseBody(p: PortInUse) {
  return {
    error: `Port ${p.port}/${p.proto} is already in use on this host (another container or service). Free it, or change this instance's ports, then deploy again.`,
    code: 'PORT_IN_USE',
    port: p.port,
    proto: p.proto,
  };
}
