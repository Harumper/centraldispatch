// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2b — Master-wide certificate decisions (the TLS source switch, the acme.json import) are an
 * ADMIN's, like the termination and custody of a domain (lot C3): any other role — a scoped operator
 * included — is refused visibly, 403 ADMIN_ONLY with the reason.
 */
import type { NextFunction, Request, Response } from 'express';
import { accessFor } from './roleAuth.js';
import type { SessionUser } from '../types/api.js';

export function adminOnly(what: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const access = await accessFor(req, (req.session as { user?: SessionUser } | undefined)?.user as SessionUser);
    if (access.role === 'ADMIN') return next();
    return res.status(403).json({ error: `Only an administrator may ${what}`, code: 'ADMIN_ONLY' });
  };
}
