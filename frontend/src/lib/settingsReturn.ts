// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte, lot 1 — the sidebar's "back" leaves the settings for the last page visited outside
 * them (this browser tab: sessionStorage), the dashboard when there is none. Storage may be unavailable
 * (private window, blocked site data): every access is guarded and the fallback always works.
 */

/** Inside the settings: the bare `/settings` (a redirect) or one of its sections. */
export const isSettingsPath = (path: string) => path === '/settings' || path.startsWith('/settings/');

export const RETURN_PATH_KEY = 'cd.settings.returnPath';
const FALLBACK = '/';

export function rememberReturnPath(path: string): void {
  try { sessionStorage.setItem(RETURN_PATH_KEY, path); } catch { /* storage unavailable: the fallback applies */ }
}

export function settingsReturnPath(): string {
  try {
    const path = sessionStorage.getItem(RETURN_PATH_KEY);
    // Only an in-app path (never a scheme or a protocol-relative URL), and never back into the settings.
    return path && path.startsWith('/') && !path.startsWith('//') && !isSettingsPath(path.split(/[?#]/)[0]) ? path : FALLBACK;
  } catch {
    return FALLBACK;
  }
}
