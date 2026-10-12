// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C3 (decision 1, JS) — where a domain's TLS ends (`tlsTermination`) and who holds its key
 * (`dispatcherCustody`) are ADMIN decisions: CENTRAL custody takes a key out of CD, a termination flip
 * changes the trust topology. Any other role — a scoped operator included — is refused, visibly (403
 * with the reason). The safe direction: it can be relaxed later.
 */
import type { Request } from 'express';
import { accessFor } from './roleAuth.js';
import type { SessionUser } from '../types/api.js';

type TerminationFields = { tlsTermination?: unknown; dispatcherCustody?: unknown };

/** The refusal message, or null when the change is allowed (no change of either field, or an admin). */
export async function terminationChangeRefusal(req: Request, previous: { tlsTermination: string; dispatcherCustody: string }, updates: TerminationFields): Promise<string | null> {
  const changes = (updates.tlsTermination !== undefined && updates.tlsTermination !== previous.tlsTermination)
    || (updates.dispatcherCustody !== undefined && updates.dispatcherCustody !== previous.dispatcherCustody);
  if (!changes) return null;
  const access = await accessFor(req, (req.session as { user?: SessionUser } | undefined)?.user as SessionUser);
  return access.role === 'ADMIN' ? null : 'Only an administrator may change where a domain\'s TLS ends (tlsTermination) or who holds its key (dispatcherCustody)';
}
