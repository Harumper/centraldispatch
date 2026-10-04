// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Traefik versions offered by the settings picker: stable tags from Docker Hub, BOUNDED to the
 * range the generated config supports (traefikVersionPolicy: v3.3.0 to < v4) — no v2.x, no
 * prerelease, no `latest`. Cached in memory so the Hub is not hammered.
 */
import { isSupportedVersion, parseStableVersion, compareVersions, type Version } from './traefik/traefikVersionPolicy.js';

// `name=v3.` narrows the listing to the v3 line (substring match); a few pages cover it all.
const DOCKER_HUB_TAGS = 'https://hub.docker.com/v2/repositories/library/traefik/tags?page_size=100&name=v3.';
const MAX_PAGES = 10;

export interface TraefikVersion {
  tag: string;    // e.g. "v3.7.13"
  image: string;  // e.g. "traefik:v3.7.13"
}

interface CacheEntry {
  at: number;
  versions: TraefikVersion[];
}

let cache: CacheEntry | null = null;
const TTL_MS = 60 * 60 * 1000; // 1h

async function fetchTagNames(): Promise<string[]> {
  const names: string[] = [];
  let url: string | null = DOCKER_HUB_TAGS;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Docker Hub responded ${res.status}`);
    const data = (await res.json()) as { results?: Array<{ name: string }>; next?: string | null };
    for (const r of data.results ?? []) names.push(r.name);
    url = data.next ?? null;
  }
  return names;
}

/**
 * Supported stable Traefik versions, newest first. `now` is injected so the cache TTL stays
 * testable and the module avoids a hidden Date.now() call.
 */
export async function getTraefikVersions(now: number = Date.now()): Promise<TraefikVersion[]> {
  if (cache && now - cache.at < TTL_MS) return cache.versions;

  // Traefik publishes both "3.7.13" and "v3.7.13" (same image) — keep one per version,
  // preferring the canonical "v"-prefixed tag.
  const byVersion = new Map<string, { v: Version; tag: string }>();
  for (const name of await fetchTagNames()) {
    const v = parseStableVersion(name);
    if (!v || !isSupportedVersion(v)) continue;
    const key = v.join('.');
    const current = byVersion.get(key);
    if (!current || (name.startsWith('v') && !current.tag.startsWith('v'))) byVersion.set(key, { v, tag: name });
  }

  const versions = [...byVersion.values()]
    .sort((a, b) => compareVersions(b.v, a.v))
    .map(({ tag }) => ({ tag, image: `traefik:${tag}` }));

  cache = { at: now, versions };
  return versions;
}
