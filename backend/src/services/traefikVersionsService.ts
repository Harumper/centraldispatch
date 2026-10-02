// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Fetches available Traefik image tags from Docker Hub so the UI can offer
 * a version picker. Results are cached in-memory to avoid hammering the API.
 */
const DOCKER_HUB_TAGS =
  'https://hub.docker.com/v2/repositories/library/traefik/tags?page_size=100&ordering=last_updated';

const STABLE_SEMVER = /^v?(\d+)\.(\d+)\.(\d+)$/; // excludes rc/beta/latest

export interface TraefikVersion {
  tag: string;    // e.g. "v3.7.5"
  image: string;  // e.g. "traefik:v3.7.5"
}

interface CacheEntry {
  at: number;
  versions: TraefikVersion[];
}

let cache: CacheEntry | null = null;
const TTL_MS = 60 * 60 * 1000; // 1h

function parseVersion(name: string): [number, number, number] | null {
  const m = name.match(STABLE_SEMVER);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * Returns stable Traefik versions, newest first. `now` is injected so the
 * cache TTL stays testable and the module avoids a hidden Date.now() call.
 */
export async function getTraefikVersions(now: number = Date.now()): Promise<TraefikVersion[]> {
  if (cache && now - cache.at < TTL_MS) return cache.versions;

  const res = await fetch(DOCKER_HUB_TAGS, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`Docker Hub responded ${res.status}`);
  }
  const data = (await res.json()) as { results?: Array<{ name: string }> };

  // Traefik publishes both "3.7.5" and "v3.7.5" (same image) — keep one per
  // version, preferring the canonical "v"-prefixed tag.
  const byVersion = new Map<string, string>();
  for (const r of data.results ?? []) {
    const parsed = parseVersion(r.name);
    if (!parsed) continue;
    const key = parsed.join('.');
    const current = byVersion.get(key);
    if (!current || (r.name.startsWith('v') && !current.startsWith('v'))) {
      byVersion.set(key, r.name);
    }
  }

  const versions = [...byVersion.entries()]
    .sort((a, b) => {
      const [pa, pb] = [a[0].split('.').map(Number), b[0].split('.').map(Number)];
      return pb[0] - pa[0] || pb[1] - pa[1] || pb[2] - pa[2];
    })
    .map(([, tag]) => ({ tag, image: `traefik:${tag}` }));

  cache = { at: now, versions };
  return versions;
}
