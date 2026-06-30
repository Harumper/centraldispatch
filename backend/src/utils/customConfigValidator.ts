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

  return { ok: true, doc: doc as Record<string, unknown> };
}
