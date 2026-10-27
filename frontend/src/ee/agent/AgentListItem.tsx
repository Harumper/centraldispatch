// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** One agent in the agents list (lot agent-2): name → its page, backend / host, health, mode, version, what it serves. */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { HEALTH_STYLE, type Agent } from './agentApi';

export default function AgentListItem({ agent }: { agent: Agent }) {
  const { t } = useTranslation('agent');
  const outside = agent.agentDeployments.filter((d) => d.outOfPerimeter).length;
  const failing = agent.agentDeployments.filter((d) => d.lastError).length;
  return (
    <li>
      <Link to={`/agents/${agent.id}`} data-testid="agent-row"
        className="flex items-start gap-3 px-4 py-3 rounded-lg border border-border bg-surface-secondary hover:bg-surface-tertiary transition-colors">
        <div className="p-2 rounded-lg bg-cat-agent-badge shrink-0"><ShieldCheckIcon className="h-5 w-5 text-cat-agent" /></div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="min-w-0">
            <p className="text-sm font-medium text-content-primary truncate">{agent.name}</p>
            <p className="text-xs text-content-muted font-mono truncate">{agent.backend.name} · {agent.agentHost ?? agent.backend.host}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={`text-xs px-2 py-0.5 rounded ${HEALTH_STYLE[agent.health]}`} data-testid="agent-row-health">{t(`health.${agent.health}`)}</span>
            <span className="text-xs px-2 py-0.5 rounded badge-neutral" data-testid="agent-row-custody">{t(`list.custody.${agent.custody}`)}</span>
            <span className="text-xs text-content-secondary">{agent.agentVersion ? `v${agent.agentVersion}` : t('unknownVersion')}</span>
            <span className="text-xs text-content-secondary">{t('list.deployments', { count: agent.agentDeployments.length })}</span>
            {failing > 0 && <span className="text-xs text-danger">{t('list.failing', { count: failing })}</span>}
            {outside > 0 && <span className="text-xs text-warning">{t('list.outside', { count: outside })}</span>}
          </div>
        </div>
        <ChevronRightIcon className="h-4 w-4 text-content-muted self-center shrink-0" />
      </Link>
    </li>
  );
}
