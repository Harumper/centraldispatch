// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Agents space (lot agent-2, /agents) — the Pro « agents » entry of the main navigation, ADMIN only (the API it reads,
 * GET /api/agent/agents, needs settings:read — the ADMIN role's — and is refused to every delegated account):
 *  - the backend certificate agents (AGENT_ENABLED): health, mode, version, what each serves → its page /agents/:id;
 *  - the cert broker's consumers (DELEGATION_ENABLED), the section that was routable but out of the settings menu.
 * An agent registers from its backend's page (tab « Certificate agent »): no « add » button here.
 */
import { Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CpuChipIcon } from '@heroicons/react/24/outline';
import { DataViewHeader } from '../../components/DataView';
import { useAuthStore } from '../../stores/authStore';
import { useFeatures } from '../../hooks/useFeatures';
import { eeLazy } from '../../eeModules';
import { agentApi } from './agentApi';
import AgentListItem from './AgentListItem';

const CertConsumersSection = eeLazy('delegation', 'CertConsumersSection');
const title = 'text-sm font-semibold text-content-secondary uppercase tracking-wider';

function AgentList() {
  const { t } = useTranslation('agent');
  const { data: agents, isLoading, isError } = useQuery({ queryKey: ['agents'], queryFn: agentApi.list, refetchInterval: 30_000 });
  if (isLoading) return <p className="text-sm text-content-muted">{t('list.loading')}</p>;
  if (isError) return <p className="text-sm text-danger" role="alert">{t('errors.generic')}</p>;
  if (!agents?.length) return <p className="text-sm text-content-muted" data-testid="agents-empty">{t('list.empty')}</p>;
  return <ul className="space-y-2" data-testid="agents-list">{agents.map((a) => <AgentListItem key={a.id} agent={a} />)}</ul>;
}

export default function AgentsPage() {
  const { t } = useTranslation('agent');
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const features = useFeatures();
  return (
    <div className="p-4 sm:p-8">
      <DataViewHeader title={t('list.title')} subtitle={t('list.subtitle')} icon={CpuChipIcon} />
      {!isAdmin ? <p className="text-sm text-warning" data-testid="agents-admin-only">{t('list.adminOnly')}</p> : (
        <div className="space-y-10">
          {features.agent && (
            <section className="space-y-3" data-testid="agents-section">
              <h2 className={title}>{t('list.agents')}</h2>
              <p className="text-sm text-content-muted">{t('list.howToAdd')}</p>
              <AgentList />
            </section>
          )}
          {features.delegation && (
            <section data-testid="agents-consumers">{/* the section brings its own heading */}
              <Suspense fallback={null}><CertConsumersSection /></Suspense>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
