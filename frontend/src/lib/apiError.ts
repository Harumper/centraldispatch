// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Extract a human-readable message from a failed API call.
 *
 * The backend answers every error with `{ error: string, ... }`. Callers used
 * to inline `e.response?.data?.error || 'fallback'` with a different type
 * annotation each time; this helper is the single place that knows the shape
 * and tolerates every form we receive: a typed AxiosError, a structurally
 * similar object, or an `unknown` from a catch block.
 *
 * Returns `fallback` when no usable message is present (network error, HTML
 * error page from a proxy, non-object payload).
 */
import { describeDependencyError } from './deletionImpact';

export function getApiErrorMessage(e: unknown, fallback: string): string {
  if (!e || typeof e !== 'object') return fallback;
  // U2: standard "still referenced" answer → count + nature of the dependencies
  const dependency = describeDependencyError(e);
  if (dependency) return dependency;
  const data = (e as { response?: { data?: unknown } }).response?.data;
  if (!data || typeof data !== 'object') return fallback;
  const { error, message } = data as { error?: unknown; message?: unknown };
  if (typeof error === 'string' && error.trim()) return error;
  if (typeof message === 'string' && message.trim()) return message;
  return fallback;
}
