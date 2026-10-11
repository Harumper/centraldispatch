// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Service page → « served by agent X (vN, healthy) » — READ-ONLY, with a link to the agent. No
 * update button here: the versioned unit is the agent, updated from its own page.
 */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { agentApi, HEALTH_STYLE } from './agentApi';

export default function ServiceAgents({ serviceId }: { serviceId: string }) {
  const { t } = useTranslation(['agent']);
  const { data } = useQuery({ queryKey: ['agent-service', serviceId], queryFn: () => agentApi.forService(serviceId), refetchInterval: 30_000 });
  if (!data?.length) return null;
  return (
    <div className="mb-6 space-y-2" data-testid="service-agents">
      {data.map((d) => (
        <div key={d.deploymentId} className="flex flex-wrap items-center gap-2 bg-surface-tertiary/50 rounded-lg px-4 py-3 text-sm">
          <ShieldCheckIcon className="h-5 w-5 text-primary-400" />
          <span className="text-content-secondary">{t('agent:service.servedBy')}</span>
          <Link to={`/agents/${d.agent.id}`} className="text-primary-400 hover:text-primary-300 font-medium">{d.agent.name}</Link>
          <span className="text-content-muted">({d.agent.version ? `v${d.agent.version}` : t('agent:unknownVersion')})</span>
          <span className={`text-xs px-2 py-0.5 rounded ${HEALTH_STYLE[d.agent.health]}`}>{t(`agent:health.${d.agent.health}`)}</span>
          <span className="text-xs text-content-muted">{t(`agent:custody.${d.agent.custody}`)} · {d.names.join(', ')}</span>
        </div>
      ))}
    </div>
  );
}
