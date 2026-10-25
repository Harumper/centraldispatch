// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * P1 v2 — backend access by grant, for a scoped OPERATOR only (its Scope carries `grantee`): the backends granted to it
 * are its target perimeter, each with a mode —
 *  - FULL: edit the backend (its host under the delegated host floor, delegatedHost.ts, unchanged), attach it, delete
 *    it when unused; ports within the grant's range when one is set;
 *  - PORT_SCOPED: a shared backend — attach / junctions / a route URL ONLY on a port within the range; never edited;
 *  - LOCKED: on one of its services, read-only — no attach, no junction change or detach, no route URL on it; its routes
 *    can still be toggled.
 * A NEW backend host is the account's `canCreateBackends` flag (off = admin-only); created, it is granted FULL.
 * Owner / admin (scope null), CLIENT and VIEWER never reach this: their rules are unchanged.
 */
import prisma from '../config/database.js';
import type { Scope } from './scope.js';

export interface Grant { mode: 'FULL' | 'PORT_SCOPED' | 'LOCKED'; portStart: number | null; portEnd: number | null }
export interface GrantRefusal { status: number; error: string; code: string }

export const BACKEND_LOCKED: GrantRefusal = { status: 403, code: 'BACKEND_LOCKED', error: 'This backend is managed by an administrator: you can use it as it is, not change it' };
export const BACKEND_CREATE_FORBIDDEN: GrantRefusal = { status: 403, code: 'BACKEND_CREATE_FORBIDDEN', error: 'Adding a new backend host is reserved to an administrator for your account: ask for the backend to be granted to you' };
export const portOutOfRange = (port: number, g: Grant): GrantRefusal => ({
  status: 403, code: 'BACKEND_PORT_OUT_OF_RANGE',
  error: g.portStart !== null && g.portEnd !== null ? `Port ${port} is outside your range on this backend (${g.portStart}-${g.portEnd})` : `No port range is assigned to you on this backend`,
});

export async function grantOf(userId: string, backendId: string): Promise<Grant | null> {
  return prisma.backendAccessGrant.findUnique({ where: { userId_backendId: { userId, backendId } }, select: { mode: true, portStart: true, portEnd: true } });
}

/** A port the grant lets the account use (PORT_SCOPED without a range: none; FULL without a range: any). */
export function portAllowed(g: Grant, port: number): boolean {
  if (g.portStart === null || g.portEnd === null) return g.mode === 'FULL';
  return port >= g.portStart && port <= g.portEnd;
}

/** Using a granted backend on `port` (attach, junction, route URL): LOCKED never, a range always obeyed. */
export function useRefusal(g: Grant, port: number | null): GrantRefusal | null {
  if (g.mode === 'LOCKED') return BACKEND_LOCKED;
  return port !== null && !portAllowed(g, port) ? portOutOfRange(port, g) : null;
}

/** P1 v2-c — the access a scoped operator has on each listed backend (`access`: mode + range), for its screens. */
export async function withAccess<T extends { id: string }>(scope: Scope | null, rows: T[]): Promise<Array<T & { access?: Grant }>> {
  if (!scope?.grantee || rows.length === 0) return rows;
  const grants = await prisma.backendAccessGrant.findMany({ where: { userId: scope.grantee, backendId: { in: rows.map((r) => r.id) } }, select: { backendId: true, mode: true, portStart: true, portEnd: true } });
  const byId = new Map(grants.map((g) => [g.backendId, { mode: g.mode, portStart: g.portStart, portEnd: g.portEnd }]));
  return rows.map((r) => (byId.has(r.id) ? { ...r, access: byId.get(r.id)! } : r));
}

export async function mayCreateBackends(userId: string): Promise<boolean> {
  return (await prisma.user.findUnique({ where: { id: userId }, select: { canCreateBackends: true } }))?.canCreateBackends === true;
}

/** The hook a handler hands to the backend creation: a scoped operator gets FULL on the backend it just created. */
export function creatorGrant(scope: Scope | null): ((backendId: string) => Promise<void>) | undefined {
  const userId = scope?.grantee;
  if (!userId) return undefined;
  return async (backendId) => {
    await prisma.backendAccessGrant.upsert({
      where: { userId_backendId: { userId, backendId } }, update: {},
      create: { userId, backendId, mode: 'FULL', createdById: userId },
    });
  };
}
