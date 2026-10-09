// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation — route guards for a CLIENT or a scoped viewer / operator, run BEFORE the handler
 * (and before requirePermission):
 *  - observableInstance (D2, reads) and operableInstance (D3, actions): the `:id` instance must
 *    be one of the account's granted instances and never a Master;
 *  - operableService (D3): the `:id` service must be in the perimeter (exclusive);
 *  - scopedDomain / scopedRoute / scopedService / scopedBackend (scoped writes and deletes):
 *    the `:id` resource must be in the perimeter (exclusive for services and backends).
 * Anything else — another perimeter's, a Master, a shared service, a missing id — is the same 404,
 * so an action is never started before the check. No effect for unscoped accounts.
 */
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import prisma from '../config/database.js';
import { scopeFor, scopeWhere, withScope, isInScope, type Scope, type ScopeType } from '../utils/scope.js';

function guard(notFound: string, inScope: (scope: Scope, id: string) => Promise<boolean>): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const scope = await scopeFor(req);
      if (!scope) return next();
      if (!(await inScope(scope, String(req.params.id)))) {
        res.status(404).json({ error: notFound });
        return;
      }
      next();
    } catch (error) {
      console.error('[Delegation] Scope guard failed:', (error as Error).message);
      res.status(500).json({ error: 'Access check failed' }); // never fall through on error
    }
  };
}

const instanceIn = async (scope: Scope, id: string) =>
  (await prisma.traefikInstance.count({ where: withScope({ id }, scopeWhere.observableInstance(scope)) })) > 0;

/** D2 — observation (logs, stats, metrics, WAF, entry points) of an own, non-Master instance. */
export const observableInstance: RequestHandler = guard('Instance not found', instanceIn);
/** D3 — operations (restart, recreate) on an own, non-Master instance; distinct so the inventory can tell them apart. */
export const operableInstance: RequestHandler = guard('Instance not found', instanceIn);
/** D3 — health-check of an own (exclusive) service. */
export const operableService: RequestHandler = guard('Service not found', async (scope, id) =>
  (await prisma.service.count({ where: withScope({ id }, scopeWhere.service(scope)) })) > 0);

const inScope = (type: ScopeType) => (scope: Scope, id: string) => isInScope(scope, type, id);
/** Scoped writes / deletes on a domain, route, service or backend of the perimeter. */
export const scopedDomain: RequestHandler = guard('Domain not found', inScope('domain'));
export const scopedRoute: RequestHandler = guard('Route not found', inScope('route'));
export const scopedService: RequestHandler = guard('Service not found', inScope('service'));
export const scopedBackend: RequestHandler = guard('Backend not found', inScope('backend'));
