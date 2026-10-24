// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Docker guard — the policy. Lot E2: the endpoint allowlist (endpoints.ts). Lot E3: the content rules on the bodies the
 * guard buffers — container create (createPolicy.ts), exec and networks (runtimePolicy.ts). A refusal is journalled as
 * `would-deny` in audit mode (forwarded anyway) and answered 403 in enforce mode.
 */
import type { Classified } from './endpoints.js';
import type { Policy, Verdict } from './proxy.js';
import type { GuardConfig } from './config.js';
import { createReasons, type CreateBody } from './createPolicy.js';
import { execReasons, networkCreateReasons, networkConnectReasons, type ExecBody, type Inspect } from './runtimePolicy.js';

export function endpointPolicy(c: Classified, _body: unknown, method: string): Verdict {
  return c.endpoint ? { reasons: [] } : { reasons: [`endpoint not used by CentralDispatch: ${method} ${c.path}`] };
}

const obj = <T>(body: unknown): T => (body && typeof body === 'object' ? body : {}) as T;

export function buildPolicy(cfg: GuardConfig, inspect: Inspect): Policy {
  return async (c, body, method) => {
    const base = endpointPolicy(c, body, method);
    if (base.reasons.length) return base;
    switch (c.endpoint) {
      case 'containers.create': {
        const b = obj<CreateBody & { Image?: string }>(body);
        return { reasons: await createReasons(b, cfg), summary: `${b.Image ?? '?'} as ${b.User || 'image default'}` };
      }
      case 'containers.exec': {
        const b = obj<ExecBody>(body);
        return { reasons: await execReasons(c.id ?? '', b, inspect), summary: (b.Cmd ?? []).join(' ') };
      }
      case 'networks.create': {
        const b = obj<{ Name?: string; Driver?: string }>(body);
        return { reasons: networkCreateReasons(b), summary: `${b.Name ?? '?'} (${b.Driver ?? 'bridge'})` };
      }
      case 'networks.connect':
        return { reasons: await networkConnectReasons(c.id ?? '', obj<{ Container?: string }>(body), cfg, inspect) };
      default:
        return { reasons: [] };
    }
  };
}
