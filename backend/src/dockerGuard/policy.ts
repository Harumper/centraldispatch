// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Docker guard — the policy. Lot E2: the endpoint allowlist (endpoints.ts) only; a call outside it is refused (journalled
 * as `would-deny` in audit mode). Lot E3 adds the content rules on the bodies the guard buffers.
 */
import type { Classified } from './endpoints.js';
import type { Verdict } from './proxy.js';

export function endpointPolicy(c: Classified, _body: unknown, method: string): Verdict {
  return c.endpoint ? { reasons: [] } : { reasons: [`endpoint not used by CentralDispatch: ${method} ${c.path}`] };
}
