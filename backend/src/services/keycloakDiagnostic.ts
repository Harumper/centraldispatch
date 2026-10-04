// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Keycloak configuration diagnostic (K2): tests the config point by point, server-side
 * (the backend can reach Keycloak, the browser often cannot). Every probe is capped at
 * 5 s. The client secret NEVER appears in the result or the logs — only its presence.
 * K3 renders these checks in Settings; the endpoint is admin-only (settings:write).
 */

export type CheckStatus = 'ok' | 'warning' | 'fail';
export type CheckId = 'variables' | 'reachable' | 'realm' | 'client' | 'redirectUri' | 'emailVerified';
export interface DiagnosticCheck {
  id: CheckId;
  status: CheckStatus;
  detail: string;
  /** redirectUri only: the EXACT value to allow in the Keycloak client, and the env var that produced it. */
  value?: string;
  source?: string;
}

type Env = Record<string, string | undefined>;
type FetchLike = typeof fetch;
const TIMEOUT_MS = 5_000;

/** Network failures as an operator can act on them, never a raw stack. */
function translateNetworkError(error: unknown): string {
  const e = error as { name?: string; code?: string; message?: string; cause?: { code?: string; message?: string } };
  const code = e.cause?.code ?? e.code ?? '';
  const msg = e.cause?.message ?? e.message ?? '';
  if (e.name === 'TimeoutError' || e.name === 'AbortError') return `no answer within ${TIMEOUT_MS / 1000} s (timeout) — Keycloak down, or filtered by a firewall`;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'hostname not found (DNS) — check KEYCLOAK_URL and that this server resolves it';
  if (code === 'ECONNREFUSED') return 'connection refused — Keycloak not listening on this address/port';
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return 'host unreachable — routing/firewall between this server and Keycloak';
  if (code.startsWith('ERR_TLS') || /CERT|certificate/i.test(code) || /certificate/i.test(msg)) return 'TLS certificate rejected — self-signed or unknown CA on the Keycloak host';
  return msg || 'unknown network error';
}

function probe(fetchFn: FetchLike, url: string, init: RequestInit = {}): Promise<Response> {
  return fetchFn(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
}

function checkVariables(env: Env): DiagnosticCheck {
  const missing = (['KEYCLOAK_URL', 'KEYCLOAK_REALM', 'KEYCLOAK_CLIENT_ID', 'KEYCLOAK_CLIENT_SECRET'] as const).filter((k) => !env[k]?.trim());
  if (missing.length > 0) return { id: 'variables', status: 'fail', detail: `missing: ${missing.join(', ')} (the secret is only checked for presence)` };
  const warnings: string[] = [];
  if (env.KEYCLOAK_ENABLED !== 'true') warnings.push("KEYCLOAK_ENABLED is not 'true': the SSO button will not be offered");
  const raw = env.KEYCLOAK_URL!.trim();
  let url: URL | null = null;
  try { url = new URL(raw); } catch { return { id: 'variables', status: 'fail', detail: `KEYCLOAK_URL is not a valid URL: "${raw}"` }; }
  if (url.protocol !== 'https:') warnings.push('KEYCLOAK_URL is not https — fine on a LAN, never across the internet');
  if (raw.endsWith('/')) warnings.push('KEYCLOAK_URL ends with a slash — the app appends /realms/<realm>, giving //realms');
  if (/\/realms(\/|$)/.test(url.pathname)) warnings.push('KEYCLOAK_URL already contains /realms — it must be the server root (the app appends /realms/<realm>)');
  if (warnings.length > 0) return { id: 'variables', status: 'warning', detail: warnings.join('; ') };
  return { id: 'variables', status: 'ok', detail: 'all variables present and well-formed (secret: present)' };
}

async function checkReachable(fetchFn: FetchLike, base: string): Promise<DiagnosticCheck> {
  try {
    const res = await probe(fetchFn, `${base}/`);
    return { id: 'reachable', status: 'ok', detail: `Keycloak answered (HTTP ${res.status})` };
  } catch (error) {
    return { id: 'reachable', status: 'fail', detail: translateNetworkError(error) };
  }
}

interface RealmResult { check: DiagnosticCheck; tokenEndpoint: string | null }

async function checkRealm(fetchFn: FetchLike, base: string, realm: string): Promise<RealmResult> {
  const paths = [
    { form: 'modern', url: `${base}/realms/${realm}` },
    { form: 'legacy (/auth/realms/)', url: `${base}/auth/realms/${realm}` }, // Keycloak ≤ 16 / Wildfly
  ];
  const failures: string[] = [];
  for (const p of paths) {
    try {
      const res = await probe(fetchFn, `${p.url}/.well-known/openid-configuration`);
      if (!res.ok) { failures.push(`${p.form}: HTTP ${res.status}`); continue; }
      const doc = (await res.json()) as { issuer?: string; token_endpoint?: string };
      const tokenEndpoint = doc.token_endpoint ?? null;
      if (p.form !== 'modern') {
        return { check: { id: 'realm', status: 'warning', detail: `realm "${realm}" only answers on the legacy /auth/realms/ path (old Keycloak): set KEYCLOAK_URL to ${base}/auth` }, tokenEndpoint };
      }
      if (doc.issuer && doc.issuer !== p.url) {
        return { check: { id: 'realm', status: 'warning', detail: `discovery OK but the issuer is ${doc.issuer}, not ${p.url} — Keycloak sits behind a proxy with a different public URL; use that public URL in KEYCLOAK_URL` }, tokenEndpoint };
      }
      return { check: { id: 'realm', status: 'ok', detail: `realm "${realm}" found (issuer ${doc.issuer ?? p.url})` }, tokenEndpoint };
    } catch (error) {
      failures.push(`${p.form}: ${translateNetworkError(error)}`);
    }
  }
  return { check: { id: 'realm', status: 'fail', detail: `realm "${realm}" not found — ${failures.join('; ')}. Check KEYCLOAK_REALM (exact, case-sensitive) and KEYCLOAK_URL` }, tokenEndpoint: null };
}

/** client_credentials probe: proves whether Keycloak ACCEPTS the client id + secret. */
async function checkClient(fetchFn: FetchLike, env: Env, base: string, realm: string, tokenEndpoint: string | null): Promise<DiagnosticCheck> {
  const url = tokenEndpoint ?? `${base}/realms/${realm}/protocol/openid-connect/token`;
  const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: env.KEYCLOAK_CLIENT_ID ?? '', client_secret: env.KEYCLOAK_CLIENT_SECRET ?? '' });
  try {
    const res = await probe(fetchFn, url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
    if (res.ok) return { id: 'client', status: 'ok', detail: 'client ID and secret accepted (and the service account is enabled)' };
    const data = (await res.json().catch(() => ({}))) as { error?: string; error_description?: string };
    const description = data.error_description ? ` — Keycloak says: "${data.error_description}"` : '';
    if (data.error === 'unauthorized_client') {
      return { id: 'client', status: 'ok', detail: 'client ID and secret accepted (the client simply has no service account, which is normal)' };
    }
    if (data.error === 'invalid_client') {
      return { id: 'client', status: 'fail', detail: `client ID or secret REJECTED (invalid_client)${description}. Re-copy the secret from the client's Credentials tab` };
    }
    return { id: 'client', status: 'warning', detail: `unexpected answer (HTTP ${res.status}, ${data.error ?? 'no error code'})${description}` };
  } catch (error) {
    return { id: 'client', status: 'fail', detail: translateNetworkError(error) };
  }
}

/** Same resolution as routes/auth/keycloak.ts getApiUrl(), with the SOURCE named. */
function redirectUriCheck(env: Env): DiagnosticCheck {
  const frontend = env.FRONTEND_URL || `http://${env.SERVER_HOST || 'localhost'}:${env.FRONTEND_PORT || '23001'}`;
  const source = env.VITE_API_URL ? 'VITE_API_URL' : env.FRONTEND_URL ? 'FRONTEND_URL' : 'SERVER_HOST/FRONTEND_PORT (defaults)';
  const value = `${env.VITE_API_URL || frontend}/api/auth/callback`;
  const base = 'A redirect_uri mismatch is the single most common Keycloak error: this EXACT value must be in the client\'s "Valid redirect URIs".';
  if (env.VITE_API_URL && env.VITE_API_URL !== frontend) {
    return { id: 'redirectUri', status: 'warning', value, source, detail: `${base} It comes from VITE_API_URL (${env.VITE_API_URL}), which differs from the UI origin (${frontend}) — a VITE_API_URL inherited from dev is the known trap: unset it when the API is served behind the UI at /api` };
  }
  return { id: 'redirectUri', status: 'ok', value, source, detail: base };
}

/**
 * Known values for the prefilled setup guide (K3): config only, NO network call, and the
 * secret reduced to its presence. What the operator copies instead of guessing.
 */
export function keycloakGuideValues(env: Env = process.env) {
  const frontendUrl = env.FRONTEND_URL || `http://${env.SERVER_HOST || 'localhost'}:${env.FRONTEND_PORT || '23001'}`;
  const redirect = redirectUriCheck(env);
  let webOrigin = frontendUrl;
  try { webOrigin = new URL(frontendUrl).origin; } catch { /* keep the raw value */ }
  return {
    enabled: env.KEYCLOAK_ENABLED === 'true',
    url: env.KEYCLOAK_URL?.trim() || null,
    realm: env.KEYCLOAK_REALM?.trim() || null,
    clientId: env.KEYCLOAK_CLIENT_ID?.trim() || null,
    secretSet: !!env.KEYCLOAK_CLIENT_SECRET,
    redirectUri: redirect.value as string,
    redirectUriSource: redirect.source as string,
    frontendUrl,
    webOrigin,
  };
}

export async function diagnoseKeycloak(deps: { env?: Env; fetchFn?: FetchLike } = {}): Promise<{ checks: DiagnosticCheck[] }> {
  const env = deps.env ?? process.env;
  const fetchFn = deps.fetchFn ?? fetch;
  const variables = checkVariables(env);
  const realmName = env.KEYCLOAK_REALM?.trim() ?? '';
  let base: string | null = null;
  try { base = env.KEYCLOAK_URL?.trim() ? new URL(env.KEYCLOAK_URL.trim()).toString().replace(/\/+$/, '') : null; } catch { base = null; }

  const notTested = (id: CheckId): DiagnosticCheck => ({ id, status: 'fail', detail: 'not tested — fix the variables first (KEYCLOAK_URL / KEYCLOAK_REALM)' });
  let reachable: DiagnosticCheck, realm: RealmResult, clientCheck: DiagnosticCheck;
  if (!base || !realmName) {
    reachable = notTested('reachable'); realm = { check: notTested('realm'), tokenEndpoint: null }; clientCheck = notTested('client');
  } else {
    reachable = await checkReachable(fetchFn, base);
    realm = reachable.status === 'fail'
      ? { check: { id: 'realm', status: 'fail', detail: 'not tested — Keycloak is unreachable' }, tokenEndpoint: null }
      : await checkRealm(fetchFn, base, realmName);
    clientCheck = realm.check.status === 'fail'
      ? { id: 'client', status: 'fail', detail: 'not tested — the realm discovery failed' }
      : await checkClient(fetchFn, env, base, realmName, realm.tokenEndpoint);
  }

  return { checks: [
    variables, reachable, realm.check, clientCheck, redirectUriCheck(env),
    { id: 'emailVerified', status: 'ok', detail: 'reminder: linking an SSO identity to an existing account requires the Keycloak email to be VERIFIED (realm "Verify email", or the user\'s "Email verified" toggle); unverified emails are refused (email_unverified)' },
  ] };
}
