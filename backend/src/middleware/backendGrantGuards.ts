// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * P1 v2 — the mode of a backend granted to a scoped OPERATOR (utils/backendGrants.ts), on the routes that act on the
 * backend itself or on a junction. Mounted after scopedBackend / scopedService (which already answered 404 out of the
 * perimeter). No effect for anyone but a scoped operator (Scope.grantee): owner / admin, CLIENT, VIEWER unchanged.
 *  - PUT / DELETE /api/backends/:id: FULL only (PORT_SCOPED / LOCKED: 403 BACKEND_LOCKED — the backend is the admin's);
 *  - PUT / DELETE /api/services/:id/backends/:junctionId: never on a LOCKED backend (no change, no detach), a new port
 *    within the grant's range; a junction of a backend not granted to it: 404.
 */
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import prisma from '../config/database.js';
import { scopeFor, type Scope } from '../utils/scope.js';
import { grantOf, useRefusal, BACKEND_LOCKED, type GrantRefusal } from '../utils/backendGrants.js';

type Check = (grantee: string, req: Request) => Promise<GrantRefusal | { status: number; error: string } | null>;

function grantGuard(check: Check): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const scope: Scope | null = await scopeFor(req);
      if (!scope?.grantee) return next();
      const refusal = await check(scope.grantee, req);
      if (!refusal) return next();
      res.status(refusal.status).json({ error: refusal.error, ...('code' in refusal ? { code: refusal.code } : {}) });
    } catch (error) {
      console.error('[Delegation] Backend grant guard failed:', (error as Error).message);
      res.status(500).json({ error: 'Access check failed' }); // never fall through on error
    }
  };
}

/** Editing or deleting the backend itself: FULL only. */
export const scopedBackendFull: RequestHandler = grantGuard(async (grantee, req) => {
  const g = await grantOf(grantee, String(req.params.id));
  if (!g) return { status: 404, error: 'Backend not found' };
  return g.mode === 'FULL' ? null : BACKEND_LOCKED;
});

/** A junction of an own service: its backend's grant decides (LOCKED: nothing; a new port within the range). */
export const scopedJunction: RequestHandler = grantGuard(async (grantee, req) => {
  const junction = await prisma.serviceBackend.findUnique({ where: { id: String(req.params.junctionId) }, select: { backendId: true, port: true } });
  if (!junction) return null; // the handler answers its own 404
  const g = await grantOf(grantee, junction.backendId);
  if (!g) return { status: 404, error: 'Backend not found' };
  if (g.mode === 'LOCKED') return BACKEND_LOCKED;
  const port = (req.body as { port?: unknown } | undefined)?.port;
  return req.method === 'PUT' && typeof port === 'number' && port !== junction.port ? useRefusal(g, port) : null;
});
