// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * World latency through Globalping (api.globalping.io, jsDelivr's free probe network):
 * ONE probe per continent toward the configured PUBLIC target. Mode HTTP (default): an HTTPS
 * HEAD — a region is reachable as soon as the target ANSWERS (any status code), latency =
 * TCP connect (~1 RTT, the clean equivalent of a ping; first byte as fallback, never the
 * total, which adds DNS + TLS + server time). Mode PING: ICMP echo — fails everywhere when
 * the WAN filters ICMP (reported as such by the UI). The backend creates
 * the measurement and polls it itself (the front gets ONE answer), results come back PER
 * REGION (never averaged — a single probe can fail alone), a 60 s per-target cache keeps
 * repeated clicks from burning the anonymous quota (250 creations/h per IP), and every
 * failure degrades to a clean { status: 'unavailable' } — the caller never throws.
 * Flow validated for real on 2026-10-04 (202 + poll, finished in ~7 s).
 */

const API = 'https://api.globalping.io/v1';
const CONTINENTS = ['EU', 'NA', 'SA', 'AS', 'OC'] as const;
const POLL_INTERVAL_MS = 1_000;
const POLL_CAP_MS = 20_000;
const REQUEST_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 60_000;

export type GlobalpingMode = 'HTTP' | 'PING';

export interface RegionLatency {
  continent: string;
  country: string;
  city: string;
  /** 'ok' with a latency, or 'failed' (no HTTP answer / probe timeout / 100% loss) — shown as such. */
  status: 'ok' | 'failed';
  latencyMs: number | null;
  /** PING only (HTTP has no packet loss): null in HTTP mode. */
  lossPct: number | null;
}

export type GlobalLatency =
  | { status: 'ok'; mode: GlobalpingMode; target: string; regions: RegionLatency[]; measuredAt: string }
  | { status: 'unavailable'; reason: string };

interface CacheEntry { at: number; value: GlobalLatency }
const cache = new Map<string, CacheEntry>();

interface ProbeResult {
  probe: { continent: string; country: string; city: string };
  result: {
    status: string;
    stats?: { avg: number | null; loss: number | null }; // ping
    statusCode?: number | null; // http
    timings?: { tcp?: number | null; firstByte?: number | null; total?: number | null }; // http
  };
}

function headers(token: string | null): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  // Authorization ONLY with a real token: an empty/whitespace value would go out as
  // "Bearer " and Globalping answers 401 — anonymous requests must carry NO header at
  // all (a tokenless request is accepted, 250/h per IP).
  const t = token?.trim();
  if (t) h.Authorization = `Bearer ${t}`; // raises the quota; never logged
  return h;
}

const round = (ms: number) => Math.round(ms * 10) / 10;

function pingRegion(r: ProbeResult): Pick<RegionLatency, 'status' | 'latencyMs' | 'lossPct'> {
  const avg = r.result.stats?.avg ?? null;
  const loss = r.result.stats?.loss ?? null;
  const ok = r.result.status === 'finished' && avg !== null && loss !== 100;
  return { status: ok ? 'ok' : 'failed', latencyMs: ok ? round(avg!) : null, lossPct: loss };
}

/** Any status code = the target answered (a 308 or a 404 still proves it is reachable). */
function httpRegion(r: ProbeResult): Pick<RegionLatency, 'status' | 'latencyMs' | 'lossPct'> {
  const ok = r.result.status === 'finished' && typeof r.result.statusCode === 'number';
  const ms = r.result.timings?.tcp ?? r.result.timings?.firstByte ?? null;
  return { status: ok ? 'ok' : 'failed', latencyMs: ok && ms !== null ? round(ms) : null, lossPct: null };
}

function toRegions(results: ProbeResult[], mode: GlobalpingMode): RegionLatency[] {
  return results.map((r) => ({ continent: r.probe.continent, country: r.probe.country, city: r.probe.city, ...(mode === 'PING' ? pingRegion(r) : httpRegion(r)) }));
}

const MEASURE: Record<GlobalpingMode, object> = {
  HTTP: { type: 'http', measurementOptions: { protocol: 'HTTPS', request: { method: 'HEAD', path: '/' } } },
  PING: { type: 'ping', measurementOptions: { packets: 3 } },
};

async function runMeasurement(target: string, token: string | null, mode: GlobalpingMode, fetchFn: typeof fetch, now: () => number): Promise<GlobalLatency> {
  const create = await fetchFn(`${API}/measurements`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ ...MEASURE[mode], target, locations: CONTINENTS.map((c) => ({ continent: c, limit: 1 })) }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (create.status === 429) return { status: 'unavailable', reason: 'Globalping hourly quota reached — try again later, or set a token in Settings' };
  if (!create.ok) {
    const body = (await create.json().catch(() => ({}))) as { error?: { message?: string } };
    return { status: 'unavailable', reason: `Globalping refused the measurement (HTTP ${create.status}${body.error?.message ? `: ${body.error.message}` : ''})` };
  }
  const { id } = (await create.json()) as { id: string };

  const deadline = now() + POLL_CAP_MS;
  for (;;) {
    const res = await fetchFn(`${API}/measurements/${id}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!res.ok) return { status: 'unavailable', reason: `Globalping result unavailable (HTTP ${res.status})` };
    const m = (await res.json()) as { status: string; results: ProbeResult[] };
    if (m.status === 'finished') return { status: 'ok', mode, target, regions: toRegions(m.results, mode), measuredAt: new Date().toISOString() };
    if (now() >= deadline) return { status: 'unavailable', reason: 'Globalping measurement timed out (20 s)' };
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
}

/** Cached entry point. `deps` are injectable for tests only. */
export async function measureGlobalLatency(
  target: string,
  token: string | null,
  mode: GlobalpingMode = 'HTTP',
  deps: { fetchFn?: typeof fetch; now?: () => number } = {},
): Promise<GlobalLatency> {
  const now = deps.now ?? Date.now;
  const key = `${mode}:${target}`; // per target AND mode: switching mode measures again
  const cached = cache.get(key);
  if (cached && now() - cached.at < CACHE_TTL_MS) return cached.value;
  let value: GlobalLatency;
  try {
    value = await runMeasurement(target, token, mode, deps.fetchFn ?? fetch, now);
  } catch (error) {
    const e = error as { name?: string; cause?: { code?: string }; message?: string };
    const reason = e.name === 'TimeoutError' || e.name === 'AbortError' ? 'Globalping did not answer in time' : `Globalping unreachable (${e.cause?.code ?? e.message ?? 'network error'})`;
    value = { status: 'unavailable', reason };
  }
  // Failures are cached too: a down Globalping must not be hammered on every click.
  cache.set(key, { at: now(), value });
  return value;
}
