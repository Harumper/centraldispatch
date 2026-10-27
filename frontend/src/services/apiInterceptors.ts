// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Response-error policy of the axios client.
 *
 * Two situations send the user back to the login page:
 *  - 401: no valid session (unchanged behaviour).
 *  - 403 with `code: 'ACCOUNT_INACTIVE'`: the session is valid but the
 *    account was deactivated or is still pending approval (backend
 *    `respondIfInactive`). The user must not stay on a UI where every call
 *    fails; they are sent to /login with a `reason` so the page can explain.
 *
 * Every other 403 is a plain permission denial on one action and is left to
 * the caller (toast), never a logout.
 */
import i18next from 'i18next';
import { localizeApiError } from '../lib/apiErrorCodes';

export const ACCOUNT_INACTIVE_CODE = 'ACCOUNT_INACTIVE';

/** 429: the server asks to slow down — NEVER a logout/"server unreachable" signal. */
export function isRateLimited(error: unknown): boolean {
  return (error as ErrorLike | undefined)?.response?.status === 429;
}

const RATE_LIMIT_TOAST_EVERY_MS = 10_000;
let lastRateLimitToast = -Infinity;
/** 403 from the auth gate while the account still carries a temporary password. */
export const PASSWORD_CHANGE_REQUIRED_CODE = 'PASSWORD_CHANGE_REQUIRED';
/** Settings refonte lot 2: the personal page (it was the settings' account tab, whose old link still redirects here). */
export const PASSWORD_CHANGE_PATH = '/account';
export type LoginReason = 'inactive' | 'pending';

interface ErrorLike {
  response?: { status?: number; data?: unknown };
}

/** Returns the login URL the error should redirect to, or null when it should just be rejected. */
export function loginRedirectFor(error: unknown): string | null {
  const response = (error as ErrorLike | undefined)?.response;
  if (!response) return null;
  if (response.status === 401) return '/login';
  if (response.status !== 403) return null;
  const data = response.data as { code?: unknown; status?: unknown } | undefined;
  if (data?.code !== ACCOUNT_INACTIVE_CODE) return null;
  const reason: LoginReason = data.status === 'PENDING' ? 'pending' : 'inactive';
  return `/login?reason=${reason}`;
}

export function isPasswordChangeRequired(error: unknown): boolean {
  const response = (error as ErrorLike | undefined)?.response;
  return response?.status === 403 && (response.data as { code?: unknown } | undefined)?.code === PASSWORD_CHANGE_REQUIRED_CODE;
}

type PurgeAuth = () => void;
let purgeAuth: PurgeAuth = () => {};

/** Registered by the auth store so this module does not import it (cycle: store → api → store). */
export function registerAuthPurge(fn: PurgeAuth): void {
  purgeAuth = fn;
}

interface HandlerDeps {
  purge?: PurgeAuth;
  navigate?: (url: string) => void;
  currentPath?: () => string;
  /** Translator of the localized refusals (the app's i18next instance in production); injectable for tests. */
  translate?: (key: string) => string;
  /** 429 notifier (throttled toast in production); injectable for tests. */
  onRateLimited?: () => void;
  now?: () => number;
}

/**
 * Builds the axios `onRejected` handler. Dependencies are injectable for tests;
 * production uses the registered purge and a full navigation (which also
 * discards all in-memory state).
 */
export function createResponseErrorHandler(deps: HandlerDeps = {}) {
  const navigate = deps.navigate ?? ((url: string) => { window.location.href = url; });
  const currentPath = deps.currentPath ?? (() => window.location.pathname);
  const now = deps.now ?? Date.now;
  const onRateLimited = deps.onRateLimited ?? (async () => {
    const [{ default: toast }, { default: i18n }] = await Promise.all([import('react-hot-toast'), import('../i18n')]);
    toast.error(i18n.t('common:rateLimited'), { id: 'rate-limited' });
  });
  const translate = deps.translate ?? ((key: string) => i18next.t(key));
  return (error: unknown): Promise<never> => {
    localizeApiError(error, translate); // delegation refusals (BACKEND_*): the user's language, whoever displays them
    // Rate limited: the server is ALIVE and asking to slow down — surface it (throttled),
    // never purge the session or redirect ("server unreachable" was the lockout symptom).
    if (isRateLimited(error)) {
      if (now() - lastRateLimitToast > RATE_LIMIT_TOAST_EVERY_MS) {
        lastRateLimitToast = now();
        void onRateLimited();
      }
      return Promise.reject(error);
    }
    // Temporary password: keep the session, send the user to the only page that works.
    if (isPasswordChangeRequired(error)) {
      // Already on it: a full navigation would only loop.
      if (currentPath() !== PASSWORD_CHANGE_PATH) navigate(PASSWORD_CHANGE_PATH);
      return Promise.reject(error);
    }
    const target = loginRedirectFor(error);
    // Already on the login page (e.g. a probe answering 401): a redirect would only reload it.
    if (target && currentPath() !== '/login') {
      (deps.purge ?? purgeAuth)();
      navigate(target);
    }
    return Promise.reject(error);
  };
}
