// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot IA-3a — the « Certificate agents (backends) » section of the TLS page's « Machine identities » tab (the tab's shell
 * is the core's MachineIdentities, its sections each a Pro module). The agents that install certificates on a backend:
 * health, version, what each serves → its page /agents/:id. They are listed HERE only (never again among the DNS-01
 * broker's clients). An agent enrolls from its backend's page (tab « Certificate agent »): no « add » here.
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { agentApi } from './agentApi';
import AgentListItem from './AgentListItem';

function AgentList() {
  const { t } = useTranslation('agent');
  const { data: agents, isLoading, isError } = useQuery({ queryKey: ['agents'], queryFn: agentApi.list, refetchInterval: 30_000 });
  if (isLoading) return <p className="text-sm text-content-muted">{t('list.loading')}</p>;
  if (isError) return <p className="text-sm text-danger" role="alert">{t('errors.generic')}</p>;
  if (!agents?.length) return <p className="text-sm text-content-muted" data-testid="agents-empty">{t('list.empty')}</p>;
  return <ul className="space-y-2" data-testid="agents-list">{agents.map((a) => <AgentListItem key={a.id} agent={a} />)}</ul>;
}

export default function AgentIdentities() {
  const { t } = useTranslation('agent');
  return (
    <section className="space-y-3" data-testid="agents-section">
      <h2 className="text-lg font-semibold text-content-primary flex items-center gap-2"><ShieldCheckIcon className="h-5 w-5 text-cat-agent" />{t('list.agents')}</h2>
      <p className="text-sm text-content-muted">{t('list.howToAdd')}</p>
      <AgentList />
    </section>
  );
}
