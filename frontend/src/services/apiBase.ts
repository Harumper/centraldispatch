// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Single source of truth for the API base URL.
 *
 * Default is the RELATIVE `/api`: the UI and the API share one origin, nginx (prod)
 * or the Vite dev server proxies `/api` to the backend. The API is then not reached
 * directly by browsers, so `X-Forwarded-For` always comes from the proxy and the
 * per-IP rate limiters can trust it. `VITE_API_URL` remains an opt-in override for
 * setups that still expose the API on its own origin (e.g. the dev compose).
 */
export function resolveApiBase(override: string | undefined): string {
  return override ? `${override.replace(/\/+$/, '')}/api` : '/api';
}

export const API_BASE: string = resolveApiBase(import.meta.env.VITE_API_URL);

/** Absolute-or-relative URL for an API path, e.g. apiUrl('/traefik/events'). */
export function apiUrl(path: string, base: string = API_BASE): string {
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}
