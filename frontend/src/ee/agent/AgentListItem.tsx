// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * One agent in the agents' section (lot agent-2; lot IA-3b — SUPERVISION, absorbs T5): name → its page (where it is
 * revoked or updated, admin), backend / host, health, connection (connected, or when last seen), version, what fails or
 * fell out of its perimeter, and the DOMAINS IT SERVES — from its attachments (domainId), each a link to that domain's
 * Termination tab, where the attachment is managed (never created here: lot T3).
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { HEALTH_STYLE, type Agent } from './agentApi';
import { tlsTerminationPath } from '../../lib/tlsLinks';
import { formatDateTime } from '../../utils/formatDate';

export default function AgentListItem({ agent, domainNames }: { agent: Agent; domainNames: ReadonlyMap<string, string> }) {
  const { t } = useTranslation('agent');
  const outside = agent.agentDeployments.filter((d) => d.outOfPerimeter).length;
  const failing = agent.agentDeployments.filter((d) => d.lastError).length;
  const served = [...new Set(agent.agentDeployments.map((d) => d.domainId).filter((id): id is string => !!id))];
  const seen = agent.online ? t('list.connected') : agent.lastUsedAt ? t('list.lastSeen', { at: formatDateTime(agent.lastUsedAt) }) : t('list.neverSeen');
  return (
    <li className="flex items-start gap-3 px-4 py-3 rounded-lg border border-border bg-surface-secondary" data-testid="agent-row-item">
      <div className="p-2 rounded-lg bg-cat-agent-badge shrink-0"><ShieldCheckIcon className="h-5 w-5 text-cat-agent" /></div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <Link to={`/agents/${agent.id}`} data-testid="agent-row" className="group flex items-center gap-1 min-w-0">
          <span className="min-w-0">
            <span className="block text-sm font-medium text-link group-hover:text-link-hover truncate">{agent.name}</span>
            <span className="block text-xs text-content-muted font-mono truncate">{agent.backend.name} · {agent.agentHost ?? agent.backend.host}</span>
          </span>
          <ChevronRightIcon className="h-4 w-4 text-content-muted shrink-0" />
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className={`text-xs px-2 py-0.5 rounded ${HEALTH_STYLE[agent.health]}`} data-testid="agent-row-health">{t(`health.${agent.health}`)}</span>
          <span className="text-xs text-content-secondary" data-testid="agent-row-seen">{seen}</span>
          <span className="text-xs text-content-secondary" data-testid="agent-row-version">{agent.agentVersion ? `v${agent.agentVersion}` : t('unknownVersion')}</span>
          <span className="text-xs text-content-secondary">{t('list.deployments', { count: agent.agentDeployments.length })}</span>
          {failing > 0 && <span className="text-xs text-danger">{t('list.failing', { count: failing })}</span>}
          {outside > 0 && <span className="text-xs text-warning">{t('list.outside', { count: outside })}</span>}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" data-testid="agent-row-domains">
          <span className="text-content-secondary">{t('list.serves')}</span>
          {served.length === 0 ? <span className="text-content-muted">{t('list.noDomain')}</span> : served.map((id) => (
            <Link key={id} to={tlsTerminationPath(id)} className="text-link hover:text-link-hover break-all" data-testid="agent-row-domain">{domainNames.get(id) ?? id}</Link>
          ))}
        </p>
      </div>
    </li>
  );
}
