// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T4′ — on a backend's page (its General tab), READ ONLY: whether this backend has a cert agent, linked to the
 * agent's page — or, when it has none, where an agent is enrolled now: the Termination tab of a domain this backend
 * serves (lot T7 step 1). The backend's former « Certificate agent » tab is gone (enrollment lives in the domain).
 */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { agentApi, HEALTH_STYLE } from './agentApi';

export default function BackendAgentNote({ backendId }: { backendId: string }) {
  const { t } = useTranslation('agent');
  const { data: agents } = useQuery({ queryKey: ['agents'], queryFn: agentApi.list });
  if (!agents) return null;
  const agent = agents.find((a) => a.backendId === backendId && !a.revokedAt);
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-tertiary/50 px-4 py-3 text-sm" data-testid="backend-agent-note" data-has-agent={!!agent}>
      <ShieldCheckIcon className="h-5 w-5 text-link" aria-hidden="true" />
      {agent ? (
        <>
          <span className="text-content-secondary">{t('agent:backendNote.has')}</span>
          <Link to={`/agents/${agent.id}`} className="font-medium text-link hover:text-link-hover" data-testid="backend-agent-link">{agent.name}</Link>
          <span className={`text-xs px-2 py-0.5 rounded ${HEALTH_STYLE[agent.health]}`}>{t(`agent:health.${agent.health}`)}</span>
          {!agent.agentCertExpiresAt && <span className="text-xs text-content-muted">{t('agent:backendNote.pending')}</span>}
        </>
      ) : <span className="text-content-secondary" data-testid="backend-agent-hint">{t('agent:backendNote.none')}</span>}
    </div>
  );
}
