// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Lot T3.3a — the deployments of REVOKED agents still attached to a domain (they keep it taken until deleted). */
import type { Agent } from './agentApi';

export interface RevokedHolder { agent: Agent; depId: string }

export function revokedHolders(agents: Agent[], domainId: string): RevokedHolder[] {
  return agents.filter((a) => a.revokedAt).flatMap((a) => a.agentDeployments.filter((d) => d.domainId === domainId).map((d) => ({ agent: a, depId: d.id })));
}
