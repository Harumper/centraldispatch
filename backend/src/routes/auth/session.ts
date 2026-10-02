// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Request } from 'express';

/**
 * Anti session-fixation, shared by every login path (Keycloak callback, local
 * login, emergency login): after a successful authentication the pre-login
 * session (whose id an attacker may have planted) is discarded and a NEW id is
 * issued BEFORE the user is written. The explicit save() then guarantees the
 * store holds the new session before the browser's next request — without it
 * that request can race the store write and land unauthenticated.
 */
export async function establishSession(req: Request, apply: () => void): Promise<void> {
  await new Promise<void>((resolve, reject) => req.session.regenerate(err => (err ? reject(err) : resolve())));
  apply();
  await new Promise<void>((resolve, reject) => req.session.save(err => (err ? reject(err) : resolve())));
}
