// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Runtime validation of required secrets.
 *
 * Called once during bootstrap. In `production` any missing or obviously
 * weak secret aborts the process — refusing to start with defaults is far
 * safer than silently running with known-bad keys. In `development` we log
 * a warning instead so local dev stays convenient.
 */

const KNOWN_WEAK_SECRETS = new Set([
  // docker-compose dev defaults
  'tr43f1k_m4n4g3r_jwt_s3cr3t_k3y_2024',
  'tr43f1k_3ncrypt10n_k3y_32ch4rs',
  'traefik-manager-session-secret',
  'TrM@n4g3r2024!Secure',
  'TrM@n4g3r_DNS_2024!',
  // .env.example placeholder values (both root and backend/ examples). These are
  // >32 chars, so without an exact/prefix match they slip past the length check
  // and a copy-paste-.env.example deploy would run with publicly-known secrets.
  'change-me-to-a-random-string-at-least-32-chars',
  'CHANGE_ME_generate_with_openssl_rand_base64_48',
  'CHANGE_ME_generate_with_openssl_rand_base64_32',
  'CHANGE_ME_STRONG_PASSWORD',
  'CHANGE_ME_CLIENT_SECRET',
  // trivial defaults
  'admin',
  'change-me',
  'changeme',
  'secret',
  'password',
]);

interface SecretRule {
  env: string;
  minLength: number;
  /** When true, the secret being missing aborts in dev too (not just weak). */
  requiredInDev?: boolean;
}

const RULES: SecretRule[] = [
  { env: 'JWT_SECRET',        minLength: 32 },
  { env: 'ENCRYPTION_KEY',    minLength: 32, requiredInDev: true },
  { env: 'SESSION_SECRET',    minLength: 32 },
  // Technitium admin password: the code default was 'admin' (KNOWN_WEAK) — prod
  // refuses to boot on it, dev warns.
  { env: 'DNS_ADMIN_PASSWORD', minLength: 12 },
];

/**
 * Local (password) authentication flag. Explicit LOCAL_AUTH_ENABLED wins; when
 * unset it defaults to ON unless Keycloak is the configured backend, so a fresh
 * install can log in without SSO while an SSO deployment keeps its single door.
 * Both can be true at once (a User may carry keycloakId AND passwordHash).
 */
export function isLocalAuthEnabled(): boolean {
  const raw = process.env.LOCAL_AUTH_ENABLED;
  if (raw !== undefined && raw !== '') return raw === 'true';
  return process.env.KEYCLOAK_ENABLED !== 'true';
}

function looksWeak(value: string): boolean {
  const v = value.trim();
  if (KNOWN_WEAK_SECRETS.has(v)) return true;
  if (/^(password|secret|changeme|default)$/i.test(v)) return true;
  // Explicit placeholder marker: every `.env.example` secret is prefixed with
  // some "change-me" / "CHANGE_ME_" form. No real secret starts with it, so a
  // prefix match catches present and future placeholder variants without being
  // a fuzzy heuristic.
  if (/^change[-_ ]?me/i.test(v)) return true;
  return false;
}

/**
 * Extract the password component of a DATABASE_URL safely. Uses the URL parser
 * (not a regex) so a password with @ / ! / % survives when properly encoded.
 * Returns null on a malformed URL (left for the pg driver to surface) or when
 * there is no password.
 */
function dbPasswordFromUrl(url: string): string | null {
  try {
    const pw = new URL(url).password;
    if (!pw) return null;
    try { return decodeURIComponent(pw); } catch { return pw; }
  } catch {
    return null;
  }
}

/**
 * Night lot 5 — why ALLOW_DEV_AUTOLOGIN=true must not be set here, or null: never with NODE_ENV=production,
 * never with KEYCLOAK_ENABLED=true (a real auth backend). Pure.
 */
export function devAutoLoginConflict(env: NodeJS.ProcessEnv): string | null {
  if (env.ALLOW_DEV_AUTOLOGIN !== 'true') return null;
  const why = [env.NODE_ENV === 'production' ? 'NODE_ENV=production' : null, env.KEYCLOAK_ENABLED === 'true' ? 'KEYCLOAK_ENABLED=true' : null].filter(Boolean);
  return why.length ? `ALLOW_DEV_AUTOLOGIN=true is refused with ${why.join(' and ')} — it is an unauthenticated ADMIN bypass for local development only: remove ALLOW_DEV_AUTOLOGIN (or set it to false)` : null;
}

/**
 * Throws in production on any violation. In development, logs a warning
 * unless the rule is `strictInDev` (ENCRYPTION_KEY — the snapshot system
 * fails unsafely if this changes across runs).
 */
export function validateSecrets(): void {
  const env = process.env.NODE_ENV || 'development';
  const isProd = env === 'production';
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const rule of RULES) {
    const value = process.env[rule.env];
    if (!value) {
      const msg = `${rule.env} is not set`;
      const mustAbort = isProd || rule.requiredInDev;
      if (mustAbort) errors.push(msg);
      else warnings.push(msg);
      continue;
    }
    if (value.length < rule.minLength) {
      const msg = `${rule.env} is too short (${value.length} chars, min ${rule.minLength})`;
      if (isProd) errors.push(msg);
      else warnings.push(msg);
      continue;
    }
    if (looksWeak(value)) {
      const msg = `${rule.env} matches a known weak/default value — rotate it before running`;
      if (isProd) errors.push(msg);
      else warnings.push(msg);
    }
  }

  // KEYCLOAK_CLIENT_SECRET only matters when Keycloak is the active auth backend
  // (KEYCLOAK_ENABLED === 'true' is the canonical flag — see getKeycloakConfig).
  if (process.env.KEYCLOAK_ENABLED === 'true') {
    const ks = process.env.KEYCLOAK_CLIENT_SECRET;
    if (!ks) {
      const msg = 'KEYCLOAK_CLIENT_SECRET is not set but KEYCLOAK_ENABLED=true';
      if (isProd) errors.push(msg); else warnings.push(msg);
    } else if (looksWeak(ks)) {
      const msg = 'KEYCLOAK_CLIENT_SECRET matches a known weak/default value — rotate it before running';
      if (isProd) errors.push(msg); else warnings.push(msg);
    }
  }

  // Scrape endpoints: a token is the recommended mode; an explicit public
  // opt-in is accepted; neither means /metrics and /prometheus-sd answer 403.
  const metricsToken = process.env.METRICS_TOKEN;
  if (metricsToken) {
    if (metricsToken.length < 16) {
      const msg = `METRICS_TOKEN is too short (${metricsToken.length} chars, min 16)`;
      if (isProd) errors.push(msg); else warnings.push(msg);
    } else if (looksWeak(metricsToken)) {
      const msg = 'METRICS_TOKEN matches a known weak/default value — rotate it before running';
      if (isProd) errors.push(msg); else warnings.push(msg);
    }
  } else if (process.env.METRICS_PUBLIC === 'true') {
    warnings.push('METRICS_PUBLIC=true — /metrics and /prometheus-sd are anonymous (topology + DB load exposed to anyone reaching the API)');
  } else {
    warnings.push('neither METRICS_TOKEN nor METRICS_PUBLIC set — /metrics and /prometheus-sd answer 403 until configured');
  }

  // Database credentials: catch the example/default password embedded in DATABASE_URL.
  const dbPass = process.env.DATABASE_URL ? dbPasswordFromUrl(process.env.DATABASE_URL) : null;
  if (dbPass && looksWeak(dbPass)) {
    const msg = 'DATABASE_URL password matches a known weak/default value — rotate it before running';
    if (isProd) errors.push(msg); else warnings.push(msg);
  }

  // Night lot 5 — the dev auto-login backdoor (an ADMIN session with NO authentication) asked for where it can
  // never apply: refuse to start, naming the flag — never ignore it in silence (isDevAutoLoginActive stays the
  // second, fail-closed net). Dev proper (not production, Keycloak off) still starts with it.
  const autoLoginConflict = devAutoLoginConflict(process.env);
  if (autoLoginConflict) errors.push(autoLoginConflict);

  for (const w of warnings) console.warn(`[secrets] WARNING: ${w}`);

  if (errors.length > 0) {
    console.error('[secrets] Refusing to start — fix the following before launching:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  if (isProd) validateProdAuthBackend();
}

/**
 * Production must have at least one real authentication backend: Keycloak or
 * local password auth. With neither, the UI falls through to the emergency
 * login flow only; warning here prevents a silently-unreachable deployment.
 */
function validateProdAuthBackend(): void {
  if (process.env.KEYCLOAK_ENABLED === 'true' || isLocalAuthEnabled()) return;
  console.warn(
    '[secrets] Neither KEYCLOAK_ENABLED nor LOCAL_AUTH_ENABLED is true in production. ' +
    'Only the emergency account will be able to log in. Set LOCAL_AUTH_ENABLED=true, or ' +
    'KEYCLOAK_ENABLED=true with KEYCLOAK_URL / KEYCLOAK_REALM / KEYCLOAK_CLIENT_ID / ' +
    'KEYCLOAK_CLIENT_SECRET, or confirm the emergency account is provisioned.'
  );
}
