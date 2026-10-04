// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Which Traefik images CentralDispatch can run. The generated config is written for Traefik v3
 * and uses options that only exist from v3.3:
 *  - lower bound v3.3.0: `certificatesResolvers.*.acme.dnsChallenge.propagation.delayBeforeChecks`
 *    (staticConfigGenerator) replaces `delayBeforeCheck` in v3.3 — Traefik migration guide,
 *    https://doc.traefik.io/traefik/migrate/v3/ section "v3.2 to v3.3", "ACME DNS Certificate Resolver";
 *  - upper bound < v4: v3-only syntax and options (`ipAllowList`, v3 `HostRegexp`), nothing tested on v4.
 * Every other option the generators write exists since v3.0 or v2.
 *
 * The default is a pinned, TESTED release — never `latest`, which moves under our feet.
 */

/** Default image tag: the latest v3 release tested with the generated config. */
export const DEFAULT_TRAEFIK_TAG = 'v3.7.13';
export const DEFAULT_TRAEFIK_IMAGE = `traefik:${DEFAULT_TRAEFIK_TAG}`;
export const MIN_TRAEFIK_VERSION: readonly [number, number, number] = [3, 3, 0];
export const BELOW_TRAEFIK_MAJOR = 4;

const STABLE = /^v?(\d+)\.(\d+)\.(\d+)$/; // no rc / beta / latest / partial tags
const OFFICIAL_REPOS = new Set(['traefik', 'library/traefik', 'docker.io/traefik', 'docker.io/library/traefik']);

export type Version = [number, number, number];

export function parseStableVersion(tag: string): Version | null {
  const m = tag.match(STABLE);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function compareVersions(a: Version, b: readonly [number, number, number]): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

export function isSupportedVersion(v: Version): boolean {
  return v[0] < BELOW_TRAEFIK_MAJOR && compareVersions(v, MIN_TRAEFIK_VERSION) >= 0;
}

/** "registry:5000/org/img:tag" → repository + tag (a ':' inside the registry host is not a tag). */
export function splitImage(ref: string): { repository: string; tag: string | null } {
  const slash = ref.lastIndexOf('/');
  const colon = ref.lastIndexOf(':');
  return colon > slash ? { repository: ref.slice(0, colon), tag: ref.slice(colon + 1) } : { repository: ref, tag: null };
}

/**
 * - `supported`: the official image with a stable tag in [v3.3.0, v4);
 * - `outOfRange`: the official image with any other tag (v2.x, v4+, latest, rc, no tag) → refused;
 * - `custom`: another repository (a mirror, a private build) → accepted, but untested by us.
 */
export type ImageVerdict = 'supported' | 'outOfRange' | 'custom';

export function classifyTraefikImage(ref: string): ImageVerdict {
  const { repository, tag } = splitImage(ref.trim());
  if (!OFFICIAL_REPOS.has(repository)) return 'custom';
  const v = tag ? parseStableVersion(tag) : null;
  return v && isSupportedVersion(v) ? 'supported' : 'outOfRange';
}

export const SUPPORTED_RANGE_LABEL = `v${MIN_TRAEFIK_VERSION.join('.')} to < v${BELOW_TRAEFIK_MAJOR}`;
