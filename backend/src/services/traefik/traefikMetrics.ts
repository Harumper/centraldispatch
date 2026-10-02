// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas interactive Lot 3 — Traefik's own Prometheus metrics, read directly and on demand.
 *
 * Each managed Traefik exposes /metrics on its internal :8082 entry point (static config,
 * `metricsPort`). No Prometheus is required: the API runs `wget -qO- http://127.0.0.1:8082/metrics`
 * INSIDE the container through docker exec (the image is Alpine; EXEC is allowed by the
 * socket proxy), exactly like the existing `traefik healthcheck --ping`. The text exposition
 * is parsed here and summarised for one service, router(s) or entry point. Counters are
 * cumulative: the client derives requests/s from two readings.
 */
import type Docker from 'dockerode';
import { docker as defaultClient, findContainerByName } from './dockerClient.js';

export const TRAEFIK_METRICS_PORT = 8082;

export interface Sample { name: string; labels: Record<string, string>; value: number }

/** Minimal, robust parser of the Prometheus text exposition (HELP/TYPE ignored, labels unescaped). */
export function parsePrometheusText(text: string): Sample[] {
  const out: Sample[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{(.*)\})?\s+(\S+)(\s+\S+)?$/.exec(line);
    if (!m) continue;
    const value = Number(m[4]);
    if (Number.isNaN(value)) continue;
    out.push({ name: m[1], labels: parseLabels(m[3] ?? ''), value });
  }
  return out;
}

function parseLabels(body: string): Record<string, string> {
  const labels: Record<string, string> = {};
  const re = /([a-zA-Z_][a-zA-Z0-9_]*)="((?:[^"\\]|\\.)*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) labels[m[1]] = m[2].replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
  return labels;
}

export type FlowScope = 'service' | 'router' | 'entrypoint';
export interface FlowFilter { service?: string; routers?: string[]; entrypoint?: string }

export interface FlowSummary {
  scope: FlowScope;
  names: string[];
  found: boolean;
  requestsTotal: number;
  byClass: { '2xx': number; '3xx': number; '4xx': number; '5xx': number; other: number };
  byCode: Record<string, number>;
  durationCount: number;
  durationSumSec: number;
  avgMs: number | null;
  p95Ms: number | null;
  openConnections: number | null;
}

/** Traefik names carry the provider suffix (`@file`); accept it given or not. A trailing `*` is a prefix match. */
function matches(label: string | undefined, wanted: string[]): boolean {
  if (!label) return false;
  const strip = (n: string) => (n.endsWith('@file') ? n.slice(0, -5) : n);
  const bare = strip(label);
  return wanted.map(strip).some(w => (w.endsWith('*') ? bare.startsWith(w.slice(0, -1)) : bare === w));
}

export function summarizeFlow(samples: Sample[], filter: FlowFilter): FlowSummary {
  const scope: FlowScope = filter.service ? 'service' : filter.routers?.length ? 'router' : 'entrypoint';
  const names = filter.service ? [filter.service] : filter.routers?.length ? filter.routers : [filter.entrypoint ?? 'websecure'];
  const labelKey = scope;
  const prefix = `traefik_${scope}_`;
  const sel = samples.filter(s => s.name.startsWith(prefix) && matches(s.labels[labelKey], names));
  const summary: FlowSummary = {
    scope, names, found: sel.length > 0, requestsTotal: 0,
    byClass: { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0, other: 0 }, byCode: {},
    durationCount: 0, durationSumSec: 0, avgMs: null, p95Ms: null, openConnections: null,
  };
  const buckets = new Map<number, number>();
  for (const s of sel) {
    const metric = s.name.slice(prefix.length);
    if (metric === 'requests_total') {
      const code = s.labels.code ?? 'unknown';
      summary.requestsTotal += s.value;
      summary.byCode[code] = (summary.byCode[code] ?? 0) + s.value;
      const cls = /^[2345]\d\d$/.test(code) ? (`${code[0]}xx` as '2xx' | '3xx' | '4xx' | '5xx') : 'other';
      summary.byClass[cls] += s.value;
    } else if (metric === 'request_duration_seconds_count') summary.durationCount += s.value;
    else if (metric === 'request_duration_seconds_sum') summary.durationSumSec += s.value;
    else if (metric === 'request_duration_seconds_bucket') {
      const le = s.labels.le === '+Inf' ? Infinity : Number(s.labels.le);
      if (!Number.isNaN(le)) buckets.set(le, (buckets.get(le) ?? 0) + s.value);
    } else if (metric === 'open_connections') summary.openConnections = (summary.openConnections ?? 0) + s.value;
  }
  // Traefik v3 moved open connections to `traefik_open_connections{entrypoint}`.
  if (scope === 'entrypoint' && summary.openConnections === null) {
    const oc = samples.filter(s => s.name === 'traefik_open_connections' && matches(s.labels.entrypoint, names));
    if (oc.length > 0) summary.openConnections = oc.reduce((a, s) => a + s.value, 0);
  }
  if (summary.durationCount > 0) {
    summary.avgMs = round1((summary.durationSumSec / summary.durationCount) * 1000);
    summary.p95Ms = estimateQuantileMs(buckets, summary.durationCount, 0.95);
  }
  return summary;
}

/** Classic histogram quantile: first cumulative bucket reaching q·count, linear interpolation inside it. */
export function estimateQuantileMs(buckets: Map<number, number>, count: number, q: number): number | null {
  const sorted = [...buckets.entries()].sort((a, b) => a[0] - b[0]);
  if (sorted.length === 0 || count <= 0) return null;
  const target = q * count;
  let prevLe = 0, prevCount = 0;
  for (const [le, cum] of sorted) {
    if (cum >= target) {
      if (le === Infinity) return round1(prevLe * 1000);
      const span = cum - prevCount;
      const frac = span > 0 ? (target - prevCount) / span : 1;
      return round1((prevLe + (le - prevLe) * frac) * 1000);
    }
    prevLe = le; prevCount = cum;
  }
  return null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Run a command inside a container and return its stdout (exit code must be 0). */
export async function execCapture(client: Docker, containerId: string, cmd: string[]): Promise<string> {
  const container = client.getContainer(containerId);
  const exec = await container.exec({ Cmd: cmd, AttachStdout: true, AttachStderr: true });
  const stream = await exec.start({ hijack: true, stdin: false });
  const chunks: Buffer[] = []; const errChunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    const out = { write: (b: Buffer) => { chunks.push(Buffer.from(b)); return true; } };
    const err = { write: (b: Buffer) => { errChunks.push(Buffer.from(b)); return true; } };
    client.modem.demuxStream(stream, out as unknown as NodeJS.WritableStream, err as unknown as NodeJS.WritableStream);
    stream.on('end', () => resolve());
    stream.on('error', reject);
  });
  const info = await exec.inspect();
  if (info.ExitCode !== 0) throw new Error(`exec ${cmd[0]} exited ${info.ExitCode}: ${Buffer.concat(errChunks).toString('utf8').trim()}`);
  return Buffer.concat(chunks).toString('utf8');
}

export interface ReadMetricsDeps { client?: Docker; exec?: (client: Docker, id: string, cmd: string[]) => Promise<string> }

/** Fetch the raw /metrics text of a managed Traefik container, or null with a reason. */
export async function readTraefikMetrics(containerName: string, { client = defaultClient, exec = execCapture }: ReadMetricsDeps = {}): Promise<{ text: string } | { text: null; reason: string }> {
  const info = await findContainerByName(containerName, { client });
  if (!info) return { text: null, reason: 'Container not found (not deployed?)' };
  if (info.State !== 'running') return { text: null, reason: `Container is ${info.State}` };
  try {
    return { text: await exec(client, info.Id, ['wget', '-qO-', `http://127.0.0.1:${TRAEFIK_METRICS_PORT}/metrics`]) };
  } catch (err) {
    return { text: null, reason: `Metrics unreachable inside the container: ${(err as Error).message}` };
  }
}
