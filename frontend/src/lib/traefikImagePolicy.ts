// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Front mirror of the backend traefikVersionPolicy (the backend stays the authority: it refuses
 * an out-of-range official tag). Used to warn while typing in Settings > Traefik image.
 */
export interface TraefikImagePolicy {
  defaultImage: string;
  builtInDefault: string;
  minVersion: string; // "v3.3.0"
  belowMajor: number; // 4
}

export type ImageVerdict = 'default' | 'supported' | 'outOfRange' | 'custom';

const STABLE = /^v?(\d+)\.(\d+)\.(\d+)$/;
const OFFICIAL_REPOS = new Set(['traefik', 'library/traefik', 'docker.io/traefik', 'docker.io/library/traefik']);

function parse(tag: string): [number, number, number] | null {
  const m = tag.match(STABLE);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Empty = the default image; official + stable tag in range = supported; other official = refused; other repo = custom. */
export function classifyTraefikImage(raw: string, policy: Pick<TraefikImagePolicy, 'minVersion' | 'belowMajor'>): ImageVerdict {
  const ref = raw.trim();
  if (!ref) return 'default';
  const slash = ref.lastIndexOf('/'), colon = ref.lastIndexOf(':');
  const repository = colon > slash ? ref.slice(0, colon) : ref;
  const tag = colon > slash ? ref.slice(colon + 1) : null;
  if (!OFFICIAL_REPOS.has(repository)) return 'custom';
  const v = tag ? parse(tag) : null;
  const min = parse(policy.minVersion);
  if (!v || !min) return 'outOfRange';
  const atLeastMin = v[0] - min[0] || v[1] - min[1] || v[2] - min[2];
  return v[0] < policy.belowMajor && atLeastMin >= 0 ? 'supported' : 'outOfRange';
}
