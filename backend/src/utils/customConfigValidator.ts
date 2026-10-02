// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * FEAT-CUSTOMCFG — validate raw Traefik dynamic-config YAML before it is written
 * to custom.yml. A broken or out-of-shape document is rejected so the shared
 * Master can never be taken down (or hijacked) by a bad escape-hatch config.
 *
 * KNOWN LIMITATION (documented, not enforced here):
 *   This validator only checks SHAPE (valid YAML + top-level keys in
 *   {http, tcp, udp, tls}). It does NOT detect COLLISIONS between custom.yml and
 *   the generated config — e.g. a custom router with Host(`client.com`) could
 *   hijack a tenant's traffic, or a duplicate router/service name could clash.
 *   This is acceptable for a single trusted admin (gated by traefik:admin), but a
 *   future hardening should add router/service name + Host-rule collision
 *   detection against the generated config before writing.
 */
import yaml from 'js-yaml';

const ALLOWED_TOP_LEVEL = new Set(['http', 'tcp', 'udp', 'tls']);
const MAX_BYTES = 256 * 1024;

export type CustomConfigCheck =
  | { ok: true; doc: Record<string, unknown> }
  | { ok: false; error: string };

/**
 * Validate raw YAML intended for a Traefik file-provider dynamic config.
 * @param raw - the raw YAML text (already trimmed by the caller for emptiness)
 */
export function validateCustomDynamicConfig(raw: string): CustomConfigCheck {
  if (Buffer.byteLength(raw, 'utf8') > MAX_BYTES) {
    return { ok: false, error: 'custom config too large (>256KB)' };
  }

  let doc: unknown;
  try {
    // js-yaml v4 load() uses the safe default schema — no code execution.
    doc = yaml.load(raw);
  } catch (e) {
    return { ok: false, error: `invalid YAML: ${(e as Error).message}` };
  }

  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) {
    return { ok: false, error: 'top-level must be a YAML mapping (e.g. http:, tcp:, tls:)' };
  }

  const keys = Object.keys(doc as Record<string, unknown>);
  if (keys.length === 0) {
    return { ok: false, error: 'config has no top-level keys' };
  }

  const bad = keys.filter(k => !ALLOWED_TOP_LEVEL.has(k));
  if (bad.length > 0) {
    return { ok: false, error: `disallowed top-level keys: ${bad.join(', ')} (allowed: http, tcp, udp, tls)` };
  }

  const structural = validateStructure(doc as Record<string, unknown>);
  if (structural) return { ok: false, error: structural };

  return { ok: true, doc: doc as Record<string, unknown> };
}

// ---------------------------------------------------------------------------
// Structural validation. Traefik's file provider rejects the WHOLE dynamic
// directory when one file is malformed for it (not just for YAML): the Master
// then stops reloading generated.yml and every later change is silently lost.
// This is a light shape check of the named-entry buckets, not a full schema.
// ---------------------------------------------------------------------------
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStrArray = (v: unknown): boolean => Array.isArray(v) && v.every(x => typeof x === 'string');

function checkRouter(path: string, r: unknown, proto: string): string | null {
  if (!isObj(r)) return `${path}: must be a mapping`;
  if (proto !== 'udp' && typeof r.rule !== 'string') return `${path}: rule must be a string`;
  if (typeof r.service !== 'string') return `${path}: service must be a string`;
  if (r.entryPoints !== undefined && !isStrArray(r.entryPoints)) return `${path}: entryPoints must be a list of strings`;
  if (r.middlewares !== undefined && !isStrArray(r.middlewares)) return `${path}: middlewares must be a list of strings`;
  if (r.priority !== undefined && typeof r.priority !== 'number') return `${path}: priority must be a number`;
  return null;
}

function checkService(path: string, s: unknown, proto: string): string | null {
  if (!isObj(s)) return `${path}: must be a mapping`;
  if (s.loadBalancer !== undefined) {
    if (!isObj(s.loadBalancer) || !Array.isArray(s.loadBalancer.servers) || s.loadBalancer.servers.length === 0) {
      return `${path}: loadBalancer.servers must be a non-empty list`;
    }
    const field = proto === 'http' ? 'url' : 'address';
    for (const [i, srv] of (s.loadBalancer.servers as unknown[]).entries()) {
      if (!isObj(srv) || typeof srv[field] !== 'string') return `${path}: loadBalancer.servers[${i}].${field} must be a string`;
    }
    return null;
  }
  if (['weighted', 'mirroring', 'failover'].some(k => isObj(s[k]))) return null;
  return `${path}: needs loadBalancer, weighted, mirroring or failover`;
}

function checkMiddleware(path: string, m: unknown): string | null {
  if (!isObj(m)) return `${path}: must be a mapping`;
  const kinds = Object.keys(m);
  if (kinds.length !== 1 || !isObj(m[kinds[0]])) return `${path}: must have exactly one middleware type key with a mapping value`;
  return null;
}

function validateStructure(doc: Record<string, unknown>): string | null {
  for (const proto of ['http', 'tcp', 'udp'] as const) {
    const section = doc[proto];
    if (section === undefined) continue;
    if (!isObj(section)) return `${proto}: must be a mapping`;
    const buckets: Array<[string, (p: string, v: unknown) => string | null]> = [
      ['routers', (p, v) => checkRouter(p, v, proto)],
      ['services', (p, v) => checkService(p, v, proto)],
      ['middlewares', checkMiddleware],
      ['serversTransports', (p, v) => (isObj(v) ? null : `${p}: must be a mapping`)],
    ];
    for (const [bucket, check] of buckets) {
      const entries = section[bucket];
      if (entries === undefined) continue;
      if (!isObj(entries)) return `${proto}.${bucket}: must be a mapping of named entries`;
      for (const [name, entry] of Object.entries(entries)) {
        const err = check(`${proto}.${bucket}.${name}`, entry);
        if (err) return err;
      }
    }
  }
  if (doc.tls !== undefined && !isObj(doc.tls)) return 'tls: must be a mapping';
  return null;
}
