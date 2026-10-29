// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T3.2 — attach / edit / detach an agent deployment FROM a domain (its Termination tab), admin only: the existing
 * deployment routes, the domain always sent (`domainId`, lot T3.1 checks the names belong to it). After a change, the
 * coverage, the agents list and the agent's page are refetched — the deployment is pushed to the agent server side.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { getApiErrorMessage } from '../../lib/apiError';
import { agentApi, type DeploymentInput } from './agentApi';
import { COVERAGE_KEY } from './useDomainCoverage';

/** `detachedMsg`: the toast after a delete (lot T3.3a: « domain freed » for a revoked agent's row). */
export function useDomainAttach(domainId: string, onDone: () => void, detachedMsg?: string) {
  const { t } = useTranslation('agent');
  const qc = useQueryClient();
  const refresh = (agentId: string, msg: string) => {
    onDone(); toast.success(msg);
    for (const queryKey of [COVERAGE_KEY, ['agents'], ['agent', agentId]]) qc.invalidateQueries({ queryKey: [...queryKey] });
  };
  const err = (e: unknown) => toast.error(getApiErrorMessage(e, t('errors.generic')));
  const save = useMutation({
    mutationFn: ({ agentId, depId, d }: { agentId: string; depId?: string; d: DeploymentInput }) =>
      (depId ? agentApi.updateDeployment(agentId, depId, { ...d, domainId }) : agentApi.createDeployment(agentId, { ...d, domainId })),
    onSuccess: (_r, v) => refresh(v.agentId, t('coverage.attach.attached')), onError: err,
  });
  const detach = useMutation({
    mutationFn: ({ agentId, depId }: { agentId: string; depId: string }) => agentApi.deleteDeployment(agentId, depId),
    onSuccess: (_r, v) => refresh(v.agentId, detachedMsg ?? t('coverage.attach.detached')), onError: err,
  });
  return { save, detach };
}
