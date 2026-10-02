// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * U2 — one shape for "cannot delete: still referenced" answers.
 *
 * Every guarded DELETE route answers 409 with the same body so the UI can show
 * the count and nature of the dependencies, exactly like the backend
 * (detach-first) reference:
 *   { error, code: 'HAS_DEPENDENCIES', dependencies: [{ kind, count, items? }] }
 */
import type { Response } from 'express';

export interface Dependency {
  /** e.g. 'domains', 'services', 'routes', 'children', 'acmeHub' */
  kind: string;
  count: number;
  /** Optional names/ids to display (kept short by the caller). */
  items?: Array<{ id?: string; name: string }>;
  /** Human sentence for this dependency (what to do first). */
  hint?: string;
}

export function dependencyConflict(res: Response, entity: string, dependencies: Dependency[]): Response {
  const parts = dependencies.map(d => `${d.count} ${d.kind}`).join(', ');
  return res.status(409).json({
    error: `Cannot delete ${entity}: still referenced by ${parts}`,
    code: 'HAS_DEPENDENCIES',
    dependencies,
  });
}
