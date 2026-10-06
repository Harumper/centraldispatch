// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation D2 — route guard for the observation endpoints of an instance (`:id`): for a
 * CLIENT, the instance must be one of its granted, non-Master instances; anything else
 * (another client's, a Master, a missing id) answers the same 404. No effect for other roles.
 */
import type { Request, Response, NextFunction } from 'express';
import prisma from '../config/database.js';
import { scopeFor, scopeWhere, withScope } from '../utils/scope.js';

export async function observableInstance(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const scope = await scopeFor(req);
    if (!scope) return next();
    const id = String(req.params.id);
    const found = await prisma.traefikInstance.count({ where: withScope({ id }, scopeWhere.observableInstance(scope)) });
    if (found === 0) {
      res.status(404).json({ error: 'Instance not found' });
      return;
    }
    next();
  } catch (error) {
    console.error('[Delegation] Observation scope check failed:', (error as Error).message);
    res.status(500).json({ error: 'Access check failed' }); // never fall through on error
  }
}
