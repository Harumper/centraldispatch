// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Core side of the delegation gate, mounted once before every API route. A CLIENT session, and a
 * SCOPED viewer / operator (granted containers, module on — see roleAuth `scoped`), go through the
 * delegation module's allow-list gate; when the module is off or not part of this edition, a
 * CLIENT is refused everywhere and nobody is scoped. Other accounts and anonymous requests pass.
 * The role is read from the database (same lookup as requirePermission), never from the cookie.
 */
import type { Request, Response, NextFunction } from 'express';
import { accessFor } from './roleAuth.js';
import { isDelegationEnabled } from '../utils/features.js';
import { delegationHooks } from '../eeRegistry.js';

export async function clientGate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = req.session?.user;
  if (!user || req.method === 'OPTIONS') return next(); // no session: the routes' own auth applies
  try {
    const { role, scoped } = await accessFor(req, user);
    if (role !== 'CLIENT' && !scoped) return next();
    if (!isDelegationEnabled()) {
      res.status(403).json({ error: 'Delegation is disabled on this server', code: 'DELEGATION_DISABLED' });
      return;
    }
    const hooks = delegationHooks();
    if (!hooks) {
      res.status(403).json({ error: 'Delegation is not available in this edition', code: 'MODULE_UNAVAILABLE' });
      return;
    }
    return hooks.gate(req, res, next);
  } catch (error) {
    console.error('[Delegation] Gate check failed:', (error as Error).message);
    res.status(500).json({ error: 'Access check failed' }); // never fall through on error
  }
}
