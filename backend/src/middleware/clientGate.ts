// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation — the FAIL-CLOSED gate. Mounted once, before every API route. A CLIENT session
 * may only reach the endpoints listed in CLIENT_ALLOWLIST; everything else is 403 by default,
 * so a forgotten or new endpoint is refused, never exposed. Other roles pass untouched.
 * The role is read from the database (same lookup as requirePermission), never trusted from
 * the session cookie. With DELEGATION_ENABLED off, a CLIENT is refused everywhere.
 *
 * Opening an endpoint to clients (D1+) = adding it here AND making it filter by the client's
 * perimeter, with its BOLA tests. The route-inventory test forces that decision for every route.
 */
import type { Request, Response, NextFunction } from 'express';
import { accessFor } from './roleAuth.js';
import { isDelegationEnabled } from '../utils/features.js';

export interface AllowEntry { method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string; why: string }

/** D0: personal endpoints only — a client can sign in and see its own profile, nothing else. */
export const CLIENT_ALLOWLIST: AllowEntry[] = [
  { method: 'GET', path: '/api/auth/check', why: 'session probe' },
  { method: 'GET', path: '/api/auth/me', why: 'own identity' },
  { method: 'POST', path: '/api/auth/logout', why: 'sign out' },
  { method: 'GET', path: '/api/users/me', why: 'own profile' },
  { method: 'POST', path: '/api/users/me/password', why: 'own password' },
  { method: 'POST', path: '/api/users/me/onboarding-done', why: 'own onboarding flag' },
  { method: 'POST', path: '/api/users/me/checklist-hidden', why: 'own checklist flag' },
  { method: 'GET', path: '/api/setup/status', why: 'public app status' },
];

/** Express-style pattern match: literal segments, `:param` = one non-empty segment. */
export function pathMatches(pattern: string, path: string): boolean {
  const norm = (p: string) => p.replace(/\/+$/, '').split('/');
  const a = norm(pattern); const b = norm(path);
  return a.length === b.length && a.every((seg, i) => (seg.startsWith(':') ? b[i].length > 0 : seg === b[i]));
}

export function isClientAllowed(method: string, path: string, allowlist: AllowEntry[] = CLIENT_ALLOWLIST): boolean {
  const m = method === 'HEAD' ? 'GET' : method;
  return allowlist.some((e) => e.method === m && pathMatches(e.path, path));
}

export async function clientGate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = req.session?.user;
  if (!user || req.method === 'OPTIONS') return next(); // no session: the routes' own auth applies
  try {
    const { role } = await accessFor(req, user); // DB lookup, shared with requirePermission for this request
    if (role !== 'CLIENT') return next();
    if (!isDelegationEnabled()) {
      res.status(403).json({ error: 'Delegation is disabled on this server', code: 'DELEGATION_DISABLED' });
      return;
    }
    if (isClientAllowed(req.method, req.path)) return next();
    res.status(403).json({ error: 'Not available to client accounts', code: 'CLIENT_FORBIDDEN' });
  } catch (error) {
    console.error('[Delegation] Gate check failed:', (error as Error).message);
    res.status(500).json({ error: 'Access check failed' }); // never fall through on error
  }
}
