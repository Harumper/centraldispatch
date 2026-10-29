// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T1 — the deployments covering a domain: ONE request for every domain (the « By domain » cards and the
 * Termination tab share it), the domain's slice picked here. Read-only; [] while loading or when none.
 */
import { useQuery } from '@tanstack/react-query';
import { agentApi, type DomainCoverage } from './agentApi';

export const COVERAGE_KEY = ['agent-domain-coverage'] as const;
const NONE: DomainCoverage[] = [];

export function useDomainCoverage(domainId: string): DomainCoverage[] {
  const { data } = useQuery({ queryKey: COVERAGE_KEY, queryFn: agentApi.coverage, staleTime: 30_000, refetchInterval: 60_000 });
  return data?.[domainId] ?? NONE;
}
