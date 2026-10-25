// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * P1 v2 — what a scoped OPERATOR may do with a backend granted to it (the API adds `access` to the backends it lists for
 * such an account only; an admin's backends carry none — nothing restricted). PURE.
 *  - FULL: edit / delete it, attach it (ports within the range when one is set);
 *  - PORT_SCOPED: a shared backend — attach it on the ports of its range only, never edit / delete it;
 *  - LOCKED: read-only on its services — no attach, no junction change, no detach.
 */
export interface BackendAccess { mode: 'FULL' | 'PORT_SCOPED' | 'LOCKED'; portStart: number | null; portEnd: number | null }

/** Edit / delete the backend itself: no restriction (admin, unscoped) or FULL. */
export const canEditBackend = (a?: BackendAccess | null): boolean => !a || a.mode === 'FULL';
export const isLocked = (a?: BackendAccess | null): boolean => a?.mode === 'LOCKED';
/** The port range the account is held to, or null. */
export const portRange = (a?: BackendAccess | null): [number, number] | null =>
  a && a.portStart !== null && a.portEnd !== null ? [a.portStart, a.portEnd] : null;
/** The list badge of an access ({ label, className }) — a padlock word for LOCKED, the range otherwise; null when none. */
export function accessBadgeOf(a: BackendAccess | null | undefined, t: (k: string, o?: Record<string, unknown>) => string): { label: string; className: string } | null {
  if (!a) return null;
  if (a.mode === 'LOCKED') return { label: t('backends:access.locked'), className: 'badge-warning' };
  const r = portRange(a);
  return r ? { label: t('backends:access.ports', { start: r[0], end: r[1] }), className: 'badge-info' } : null;
}

/** A port the account may use on this backend (the server enforces the same rule). */
export function portAllowed(a: BackendAccess | null | undefined, port: number): boolean {
  if (!a) return true;
  if (a.mode === 'LOCKED') return false;
  const r = portRange(a);
  return r ? port >= r[0] && port <= r[1] : a.mode === 'FULL';
}
