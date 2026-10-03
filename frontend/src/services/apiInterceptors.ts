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
export const ACCOUNT_INACTIVE_CODE = 'ACCOUNT_INACTIVE';
/** 403 from the auth gate while the account still carries a temporary password. */
export const PASSWORD_CHANGE_REQUIRED_CODE = 'PASSWORD_CHANGE_REQUIRED';
export const PASSWORD_CHANGE_PATH = '/settings?tab=account';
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
}

/**
 * Builds the axios `onRejected` handler. Dependencies are injectable for tests;
 * production uses the registered purge and a full navigation (which also
 * discards all in-memory state).
 */
export function createResponseErrorHandler(deps: HandlerDeps = {}) {
  const navigate = deps.navigate ?? ((url: string) => { window.location.href = url; });
  const currentPath = deps.currentPath ?? (() => window.location.pathname);
  return (error: unknown): Promise<never> => {
    // Temporary password: keep the session, send the user to the only page that works.
    if (isPasswordChangeRequired(error)) {
      if (currentPath() !== '/settings') navigate(PASSWORD_CHANGE_PATH);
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
