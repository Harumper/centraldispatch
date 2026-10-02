// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * FEAT-CUSTOMCFG — collision detection between a hand-written custom.yml and the
 * generated dynamic config.
 *
 * An override is a LEGITIMATE, intentional mechanism (this is how NetBird was
 * wired through the escape hatch), so collisions are NEVER blocked here — they
 * are surfaced as WARNINGS so an override is visible and deliberate instead of
 * silent-until-something-breaks. This detector lives ONCE and is called by both
 * the dry-run validation endpoint (live UI feedback) and the apply endpoint
 * (API response) — single source of truth, no UI/backend divergence.
 */

export type CollisionType = 'router' | 'service' | 'middleware' | 'serversTransport';
export type CollisionProtocol = 'http' | 'tcp' | 'udp';

export interface ConfigCollision {
  type: CollisionType;
  protocol: CollisionProtocol;
  name: string;
  /** The custom entry redefines a key that already exists in the generated config. */
  source: 'override-generated';
}

// The named-entry buckets that exist per protocol section of a Traefik dynamic
// config. `tls.certificates` is an array (no named keys) and cannot collide, so
// it is intentionally excluded. `http.serversTransports` IS named: the generator
// emits `insecure-skip-verify` there (level-1 backend encryption), so a custom
// transport of the same name would silently override it.
const SECTIONS: Array<{ protocol: CollisionProtocol; buckets: Array<[string, CollisionType]> }> = [
  { protocol: 'http', buckets: [['routers', 'router'], ['services', 'service'], ['middlewares', 'middleware'], ['serversTransports', 'serversTransport']] },
  { protocol: 'tcp', buckets: [['routers', 'router'], ['services', 'service'], ['middlewares', 'middleware']] },
  { protocol: 'udp', buckets: [['routers', 'router'], ['services', 'service']] },
];

/** Safely read `root[protocol][bucket]` as a map of named entries, or {} if absent/malformed. */
function namedEntries(root: unknown, protocol: string, bucket: string): Record<string, unknown> {
  const proto = (root as Record<string, unknown> | null | undefined)?.[protocol];
  if (!proto || typeof proto !== 'object' || Array.isArray(proto)) return {};
  const entries = (proto as Record<string, unknown>)[bucket];
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return {};
  return entries as Record<string, unknown>;
}

/**
 * Detect every entry the custom config redefines that ALSO exists in the
 * generated config. Because both files are merged into one Traefik file-provider
 * namespace, a shared router/service/middleware name means the custom entry
 * overrides the generated one — the only collision class that matters here.
 *
 * @param customDoc    parsed custom.yml (already shape-validated), or null/undefined
 * @param generatedDoc the generated dynamic config (as written to generated.yml)
 * @returns the list of overrides (empty when there is no custom config or no overlap)
 */
export function detectCustomConfigCollisions(
  customDoc: Record<string, unknown> | null | undefined,
  generatedDoc: Record<string, unknown> | null | undefined
): ConfigCollision[] {
  if (!customDoc || !generatedDoc) return [];

  const collisions: ConfigCollision[] = [];
  for (const { protocol, buckets } of SECTIONS) {
    for (const [bucket, type] of buckets) {
      const customNames = Object.keys(namedEntries(customDoc, protocol, bucket));
      if (customNames.length === 0) continue;
      const generated = namedEntries(generatedDoc, protocol, bucket);
      for (const name of customNames) {
        if (Object.prototype.hasOwnProperty.call(generated, name)) {
          collisions.push({ type, protocol, name, source: 'override-generated' });
        }
      }
    }
  }
  return collisions;
}
