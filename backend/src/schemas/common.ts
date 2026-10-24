// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Shared Zod primitives used across schemas.
 *
 * Keep rules loose enough for legitimate edits but tight enough that obvious
 * injection vectors (scripts in names, absurd ports, paths with "..") are
 * refused at the edge.
 */
import { z } from 'zod';

export const Port = z.number().int().min(1).max(65535);

/** Service/domain/backend names: printable, bounded length, no control chars. */
export const Identifier = z.string().min(1).max(120).regex(
  /^[\w\-.@ ]+$/,
  'name may contain letters, digits, underscore, dash, dot, @ and spaces'
);

/** Hostnames or IPs — loose but disallows spaces / control chars. */
export const Host = z.string().min(1).max(253).regex(
  /^[a-zA-Z0-9]([a-zA-Z0-9\-.:]*[a-zA-Z0-9])?$/,
  'host must be a hostname or IP'
).transform((h) => h.toLowerCase()); // DNS names are case-insensitive: one spelling compared and stored (no effect on an IP)

/** Fully-qualified domain names. Same regex subset, stricter length cap. */
export const DomainName = z.string().min(1).max(253).regex(
  /^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/,
  'invalid domain name'
);

/** Subdomain labels: `@` (root), `*` / `*.api` (wildcard — routeGenerator has an
 *  explicit `subdomain === '*'` branch), `www`, `api.dev`, `_dmarc` (underscore
 *  labels are valid DNS). A cleared form input arrives as `''` and means root. */
export const Subdomain = z.preprocess(
  v => (v === '' ? '@' : v),
  z.string().min(1).max(253).regex(
    /^(@|\*|(\*\.)?[a-zA-Z0-9_]([a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?(\.[a-zA-Z0-9_]([a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?)*)$/,
    'invalid subdomain'
  )
);

/** Path prefix like `/api` — must start with `/`. Allowlisted URL path
 *  characters only (letters, digits, `/ _ - . ~` and `%XX` encoding). A
 *  backtick, parens, pipe, ampersand, whitespace, `?` or `#` are refused:
 *  some of these would break out of the backtick-quoted `PathPrefix(`…`)`
 *  matcher and inject arbitrary rule syntax into the generated Traefik config
 *  (rule injection). An allowlist can't accidentally miss a dangerous char. */
export const PathPrefix = z.string().min(1).max(512).regex(
  /^\/[A-Za-z0-9/_.~%-]*$/,
  'path must start with / and contain only URL path characters (A-Za-z 0-9 / _ - . ~ %)'
).refine(v => !v.includes('..'), 'path must not contain ".."');

/** Traefik duration like `10s`, `500ms`, `2m`. */
export const Duration = z.string().regex(
  /^\d+(ns|us|µs|ms|s|m|h)$/,
  'duration must be like "10s", "500ms" or "2m"'
);

/** Tag list — each tag is a single token: Unicode letters (accents),
 *  digits and the - _ . separators. Whitespace splits tags, so it is not
 *  allowed inside a tag. */
export const TagList = z.array(z.string().min(1).max(40).regex(/^[\p{L}\p{N}\-._]+$/u)).max(32);

/** Free-form description — length-capped, no control chars other than \n / \t. */
export const Description = z.string().max(2000).nullable().optional();

/**
 * A record whose KEY COUNT is capped BEFORE its entries are parsed: zod parses every entry and keeps one issue per failing
 * entry, so an oversized map (the JSON body allows 10 MB) would allocate an issue each — the class of GHSA-mrhx-c7xc-m3w5,
 * which zod 4.6.6 closes for bounded ARRAYS only. A non-object input falls through to the record's own type error.
 */
export function boundedRecord<K extends z.core.$ZodRecordKey, V extends z.core.SomeType>(key: K, value: V, maxKeys: number) {
  return z.unknown()
    .refine((v) => typeof v !== 'object' || v === null || Array.isArray(v) || Object.keys(v).length <= maxKeys, `at most ${maxKeys} entries`)
    .pipe(z.record(key, value));
}
