// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot T1 — whether the TLS views show « an agent covers this domain » (the Pro agent module's read-only marks, reached
 * through eeModules): an ADMIN (the coverage route is admin only), the agent module on, the Pro code present — never in
 * the core edition. The marks are DERIVED: a domain's termination stays MASTER | DISPATCHER.
 */
import { useAuthStore } from '../../stores/authStore';
import { useFeatures } from '../../hooks/useFeatures';
import { isEeAvailable, eeLazy } from '../../eeModules';

export const AgentCoverageMark = eeLazy<{ domainId: string }>('agent', 'AgentCoverageMark');
export const DomainAgentCoverage = eeLazy<{ domainId: string }>('agent', 'DomainAgentCoverage');

export function useAgentCoverageShown(): boolean {
  const role = useAuthStore((s) => s.user?.role);
  const { agent } = useFeatures();
  return role === 'ADMIN' && agent && isEeAvailable('agent');
}
