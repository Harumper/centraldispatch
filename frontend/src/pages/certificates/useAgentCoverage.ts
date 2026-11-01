// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot T1 — whether the TLS views show « an agent covers this domain » (the Pro agent module's read-only marks, reached
 * through eeModules): an ADMIN or, lot T6c, an OPERATOR (the server keeps a scoped one to its exclusive agents), the agent module on, the Pro code present — never in
 * the core edition. The marks are DERIVED: a domain's termination stays MASTER | DISPATCHER. Lot T3.2: the same gate
 * offers the attachment (attach / edit / detach an agent deployment from the domain), admin only.
 */
import { useAuthStore } from '../../stores/authStore';
import { useFeatures } from '../../hooks/useFeatures';
import { isEeAvailable, eeLazy } from '../../eeModules';
import type { DomainTls } from '../../lib/tlsHouse';

export const AgentCoverageMark = eeLazy<{ domainId: string }>('agent', 'AgentCoverageMark');
/** Lot T3.2: the domain's name (prefilled names) and the backends its services reach (the agents it may attach). */
export const DomainAgentCoverage = eeLazy<{ domainId: string; domainName: string; backends: Array<{ id: string; name: string }> }>('agent', 'DomainAgentCoverage');

/** Lot passthrough P4: « On the backend (passthrough) », per host — shown once an agent is attached to the domain. */
export const HostPassthrough = eeLazy<{ domainId: string; domainName: string; routes: Array<{ id: string; type: string; subdomain: string; pathPrefix?: string | null; serviceId?: string | null; enabled?: boolean }> }>('agent', 'HostPassthrough');

/** The backends a domain's services reach (their junctions), once each. */
export function domainBackends(v: DomainTls): Array<{ id: string; name: string }> {
  const out = new Map<string, string>();
  for (const s of v.backend.services) for (const j of s.service.backends ?? []) if (!out.has(j.backendId)) out.set(j.backendId, j.backend?.name ?? j.backendId);
  return [...out].map(([id, name]) => ({ id, name }));
}

export function useAgentCoverageShown(): boolean {
  const role = useAuthStore((s) => s.user?.role);
  const { agent } = useFeatures();
  return (role === 'ADMIN' || role === 'OPERATOR') && agent && isEeAvailable('agent'); // lot T6c: an operator too — the server applies the 1:1 rule
}
