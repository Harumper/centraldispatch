// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Vue transit TLS, lot T5 — a backend's cert agent (Pro, ee/agent), for the services list: only WHETHER one
 * runs there (its id — never its token hash, fingerprints or version), and only when the edition carries the
 * agents and they are enabled. Otherwise the plain backend, exactly as before.
 */
import { isAgentEnabled } from './features.js';
import { isEeLoaded } from '../eeRegistry.js';

export const AGENT_PRESENCE = { include: { certAgent: { select: { id: true } } } } as const;

/** `agents`: the agents are enabled AND their module is part of this edition (injectable for tests). */
export function backendInclude(agents: boolean = isAgentEnabled() && isEeLoaded('agent')): true | typeof AGENT_PRESENCE {
  return agents ? AGENT_PRESENCE : true;
}
