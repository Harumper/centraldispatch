// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation refusals (`code: 'BACKEND_*'`) speak the user's language. The server answers `{ error, code }` with an
 * English `error`; the axios error handler replaces that text AT THE SOURCE, so every caller — getApiErrorMessage or an
 * inline `response.data.error` — shows the localized one. A BACKEND_* code without a message here gets the generic
 * localized one, never the raw English text; the server's text stays readable as `serverError`. Other errors: unchanged.
 */
export const BACKEND_ERROR_CODES = [
  'BACKEND_CREATE_FORBIDDEN', 'BACKEND_LOCKED', 'BACKEND_PORT_OUT_OF_RANGE', 'BACKEND_HOST_RESERVED',
  'BACKEND_HOST_UNAVAILABLE', 'BACKEND_HOST_IP_REQUIRED', 'BACKEND_HOST_NOT_CANONICAL', 'BACKEND_HOST_IPV4_ONLY',
  'BACKEND_HOST_OUT_OF_PERIMETER', 'BACKEND_HOST_INTERNAL', 'BACKEND_HOST_UNVERIFIABLE', 'BACKEND_NOT_FOUND',
] as const;
const KNOWN = new Set<string>(BACKEND_ERROR_CODES);

/** The i18n key of a BACKEND_* code (generic for one this list does not know); null for any other code. */
export function backendErrorKey(code: unknown): string | null {
  if (typeof code !== 'string' || !code.startsWith('BACKEND_')) return null;
  return `backends:errors.${KNOWN.has(code) ? code : 'generic'}`;
}

/** Replaces the server's English message of a BACKEND_* refusal with the localized one (in place, once). */
export function localizeApiError(error: unknown, t: (key: string) => string): void {
  const data = (error as { response?: { data?: unknown } } | null)?.response?.data;
  if (!data || typeof data !== 'object') return;
  const d = data as { code?: unknown; error?: unknown; serverError?: unknown };
  const key = backendErrorKey(d.code);
  if (!key || d.serverError !== undefined) return;
  d.serverError = d.error;
  d.error = t(key);
}
