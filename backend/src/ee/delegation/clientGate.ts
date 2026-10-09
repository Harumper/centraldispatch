// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation — the FAIL-CLOSED gate. Mounted once, before every API route. A CLIENT session
 * may only reach the endpoints listed in CLIENT_ALLOWLIST; a SCOPED viewer / operator only those
 * of its role in SCOPED_ALLOWLIST (scopedAllowlist.ts). Everything else is 403 by default, so a
 * forgotten or new endpoint is refused, never exposed. Unscoped accounts pass untouched.
 * The role is read from the database (same lookup as requirePermission), never trusted from
 * the session cookie. With DELEGATION_ENABLED off, a CLIENT is refused everywhere.
 *
 * Opening an endpoint to clients (D1+) = adding it to CLIENT_ALLOWLIST (clientAllowlist.ts) AND filtering it by the
 * perimeter, with its BOLA tests. The route-inventory test forces that decision for every route.
 */
import type { Request, Response, NextFunction } from 'express';
import { accessFor } from '../../middleware/roleAuth.js';
import { isDelegationEnabled } from '../../utils/features.js';
import { scopedAllowlistFor } from './scopedAllowlist.js';
import { CLIENT_ALLOWLIST, type AllowEntry } from './clientAllowlist.js';

export { CLIENT_ALLOWLIST, type AllowEntry } from './clientAllowlist.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Pattern match: literal segments, `:param` = one UUID segment. Ids are UUIDs, and a UUID-only
 * param keeps `/api/domains/:id` from also opening a literal sibling such as `/api/domains/unassigned`.
 */
export function pathMatches(pattern: string, path: string): boolean {
  const norm = (p: string) => p.replace(/\/+$/, '').split('/');
  const a = norm(pattern); const b = norm(path);
  return a.length === b.length && a.every((seg, i) => (seg.startsWith(':') ? UUID.test(b[i]) : seg === b[i]));
}

export function findClientEntry(method: string, path: string, allowlist: AllowEntry[] = CLIENT_ALLOWLIST): AllowEntry | undefined {
  const m = method === 'HEAD' ? 'GET' : method;
  return allowlist.find((e) => e.method === m && pathMatches(e.path, path));
}

export function isClientAllowed(method: string, path: string, allowlist: AllowEntry[] = CLIENT_ALLOWLIST): boolean {
  return findClientEntry(method, path, allowlist) !== undefined;
}

export async function clientGate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = req.session?.user;
  if (!user || req.method === 'OPTIONS') return next(); // no session: the routes' own auth applies
  try {
    const { role, scoped } = await accessFor(req, user); // DB lookup, shared with requirePermission for this request
    if (role !== 'CLIENT' && !scoped) return next();
    if (!isDelegationEnabled()) {
      res.status(403).json({ error: 'Delegation is disabled on this server', code: 'DELEGATION_DISABLED' });
      return;
    }
    const client = role === 'CLIENT';
    const entry = findClientEntry(req.method, req.path, client ? CLIENT_ALLOWLIST : scopedAllowlistFor(role));
    if (entry) {
      (req as { clientPermission?: string }).clientPermission = entry.perm; // read by requirePermission
      return next();
    }
    res.status(403).json(client
      ? { error: 'Not available to client accounts', code: 'CLIENT_FORBIDDEN' }
      : { error: 'Outside the perimeter of this account', code: 'SCOPE_FORBIDDEN' });
  } catch (error) {
    console.error('[Delegation] Gate check failed:', (error as Error).message);
    res.status(500).json({ error: 'Access check failed' }); // never fall through on error
  }
}
