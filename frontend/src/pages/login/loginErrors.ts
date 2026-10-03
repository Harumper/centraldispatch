// SPDX-License-Identifier: AGPL-3.0-or-later
/** Maps a failed login (axios error) to an i18n key under `auth:errors`, pure and testable. */
import { formatDateTime } from '../../utils/formatDate';

const KNOWN_CODES = new Set(['INVALID_CREDENTIALS', 'ACCOUNT_LOCKED', 'NOT_LOCAL_ACCOUNT', 'ACCOUNT_INACTIVE', 'ACCOUNT_PENDING', 'LOCAL_AUTH_DISABLED']);

export interface LoginErrorMessage { key: string; params?: Record<string, string> }

interface ErrorLike { response?: { status?: number; data?: { code?: unknown; lockedUntil?: unknown } } }

export function loginErrorMessage(error: unknown): LoginErrorMessage {
  const response = (error as ErrorLike | undefined)?.response;
  if (!response) return { key: 'auth:errors.generic' };
  if (response.status === 429) return { key: 'auth:errors.RATE_LIMITED' };
  const code = typeof response.data?.code === 'string' ? response.data.code : '';
  if (code === 'ACCOUNT_LOCKED') {
    const until = typeof response.data?.lockedUntil === 'string' ? formatDateTime(response.data.lockedUntil) : '';
    return until ? { key: 'auth:errors.ACCOUNT_LOCKED', params: { until } } : { key: 'auth:errors.ACCOUNT_LOCKED_NO_DATE' };
  }
  if (KNOWN_CODES.has(code)) return { key: `auth:errors.${code}` };
  return { key: 'auth:errors.generic' };
}

const CALLBACK_ERRORS = new Set(['auth_not_configured', 'session_lost', 'account_inactive', 'pending_approval', 'email_unverified', 'account_conflict', 'email_missing']);

/** Key for the `?error=` query param set by the Keycloak callback, null when absent. */
export function callbackErrorKey(error: string | null): string | null {
  if (!error) return null;
  return CALLBACK_ERRORS.has(error) ? `auth:callbackErrors.${error}` : 'auth:callbackErrors.default';
}

/** Key for the `?reason=` query param set by the axios interceptor on 403 ACCOUNT_INACTIVE. */
export function reasonKey(reason: string | null): string | null {
  return reason === 'inactive' || reason === 'pending' ? `auth:reasons.${reason}` : null;
}
