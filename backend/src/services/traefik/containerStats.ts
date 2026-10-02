// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas interactive Lot 2 — live Docker stats of ONE managed container, on demand.
 *
 * One-shot `docker stats` (stream: false) through the existing Dockerode client (which
 * reaches the socket proxy via DOCKER_HOST in production; CONTAINERS=1 covers
 * /containers/{id}/stats). Normalised to what the panel shows: CPU %, memory used /
 * limit, network in/out, block I/O, plus identity from inspect (image, state, uptime,
 * ports). Never throws for a stopped or missing container: `available: false` + reason.
 */
import type Docker from 'dockerode';
import { docker as defaultClient, findContainerByName } from './dockerClient.js';

export interface ContainerIdentity {
  name: string;
  image: string | null;
  state: string;
  startedAt: string | null;
  uptimeSec: number | null;
  /** "80/tcp → 0.0.0.0:80" style lines. */
  ports: string[];
}

export interface ContainerLiveStats {
  cpuPercent: number;
  memoryUsedBytes: number;
  memoryLimitBytes: number | null;
  memoryPercent: number | null;
  netRxBytes: number;
  netTxBytes: number;
  blockReadBytes: number;
  blockWriteBytes: number;
  pids: number | null;
  sampledAt: string;
}

export interface ContainerStatsResult {
  found: boolean;
  available: boolean;
  reason?: string;
  container?: ContainerIdentity;
  stats?: ContainerLiveStats;
}

/** Raw shape of GET /containers/{id}/stats?stream=false (only the fields we read). */
export interface RawDockerStats {
  read?: string;
  cpu_stats?: { cpu_usage?: { total_usage?: number }; system_cpu_usage?: number; online_cpus?: number };
  precpu_stats?: { cpu_usage?: { total_usage?: number }; system_cpu_usage?: number };
  memory_stats?: { usage?: number; limit?: number; stats?: { cache?: number; inactive_file?: number } };
  networks?: Record<string, { rx_bytes?: number; tx_bytes?: number }>;
  blkio_stats?: { io_service_bytes_recursive?: Array<{ op?: string; value?: number }> | null };
  pids_stats?: { current?: number };
}

/** Docker CLI formula: (Δcontainer cpu / Δsystem cpu) × online CPUs × 100. */
export function normalizeDockerStats(raw: RawDockerStats, now: () => Date = () => new Date()): ContainerLiveStats {
  const cpuDelta = (raw.cpu_stats?.cpu_usage?.total_usage ?? 0) - (raw.precpu_stats?.cpu_usage?.total_usage ?? 0);
  const sysDelta = (raw.cpu_stats?.system_cpu_usage ?? 0) - (raw.precpu_stats?.system_cpu_usage ?? 0);
  const cpus = raw.cpu_stats?.online_cpus ?? 1;
  const cpuPercent = cpuDelta > 0 && sysDelta > 0 ? round1((cpuDelta / sysDelta) * cpus * 100) : 0;

  // cgroup v2 reports page cache in usage; the CLI subtracts inactive_file (v1: cache).
  const memStats = raw.memory_stats?.stats ?? {};
  const cache = memStats.inactive_file ?? memStats.cache ?? 0;
  const memoryUsedBytes = Math.max(0, (raw.memory_stats?.usage ?? 0) - cache);
  const limit = raw.memory_stats?.limit;
  // A limit around the host's full RAM (or the 64-bit max) means "unlimited".
  const memoryLimitBytes = limit && limit < 2 ** 62 ? limit : null;
  const memoryPercent = memoryLimitBytes ? round1((memoryUsedBytes / memoryLimitBytes) * 100) : null;

  let netRxBytes = 0, netTxBytes = 0;
  for (const n of Object.values(raw.networks ?? {})) { netRxBytes += n.rx_bytes ?? 0; netTxBytes += n.tx_bytes ?? 0; }

  let blockReadBytes = 0, blockWriteBytes = 0;
  for (const e of raw.blkio_stats?.io_service_bytes_recursive ?? []) {
    const op = (e.op ?? '').toLowerCase();
    if (op === 'read') blockReadBytes += e.value ?? 0;
    if (op === 'write') blockWriteBytes += e.value ?? 0;
  }

  return {
    cpuPercent, memoryUsedBytes, memoryLimitBytes, memoryPercent, netRxBytes, netTxBytes, blockReadBytes, blockWriteBytes,
    pids: raw.pids_stats?.current ?? null,
    sampledAt: raw.read && !raw.read.startsWith('0001') ? raw.read : now().toISOString(),
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function identityFromInspect(name: string, d: Docker.ContainerInspectInfo, now: () => Date): ContainerIdentity {
  const startedAt = d.State?.StartedAt && !d.State.StartedAt.startsWith('0001') ? d.State.StartedAt : null;
  const running = d.State?.Running === true;
  const ports: string[] = [];
  for (const [port, bindings] of Object.entries(d.NetworkSettings?.Ports ?? {})) {
    for (const b of bindings ?? []) ports.push(`${port} → ${b.HostIp || '0.0.0.0'}:${b.HostPort}`);
  }
  return {
    name,
    image: d.Config?.Image ?? null,
    state: d.State?.Status ?? 'unknown',
    startedAt,
    uptimeSec: running && startedAt ? Math.max(0, Math.floor((now().getTime() - new Date(startedAt).getTime()) / 1000)) : null,
    ports: ports.sort(),
  };
}

export async function collectContainerStats(
  containerName: string,
  { client = defaultClient, now = () => new Date() }: { client?: Docker; now?: () => Date } = {}
): Promise<ContainerStatsResult> {
  const info = await findContainerByName(containerName, { client });
  if (!info) return { found: false, available: false, reason: 'Container not found (not deployed?)' };
  const container = client.getContainer(info.Id);
  let inspect: Docker.ContainerInspectInfo;
  try { inspect = await container.inspect(); } catch (err) {
    return { found: true, available: false, reason: `Inspect failed: ${(err as Error).message}` };
  }
  const identity = identityFromInspect(containerName, inspect, now);
  if (!inspect.State?.Running) return { found: true, available: false, reason: `Container is ${identity.state}: no live stats`, container: identity };
  try {
    const raw = await container.stats({ stream: false }) as unknown as RawDockerStats;
    return { found: true, available: true, container: identity, stats: normalizeDockerStats(raw, now) };
  } catch (err) {
    return { found: true, available: false, reason: `Stats unavailable: ${(err as Error).message}`, container: identity };
  }
}
