// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot IA-3a — the « Certificate agents (backends) » section of the TLS page's « Machine identities » tab (the tab's shell
 * is the core's MachineIdentities, its sections each a Pro module). The agents that install certificates on a backend:
 * health, connection, version and the domains each serves (lot IA-3b: supervision) → its page /agents/:id. They are listed HERE only (never again among the DNS-01
 * broker's clients). An agent enrolls from a domain's Termination tab (lot T7; the backend's tab is gone, lot T4′): no « add » here.
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { agentApi } from './agentApi';
import { domainApi } from '../../services/api';
import AgentListItem from './AgentListItem';

function AgentList() {
  const { t } = useTranslation('agent');
  const { data: agents, isLoading, isError } = useQuery({ queryKey: ['agents'], queryFn: agentApi.list, refetchInterval: 30_000 });
  // lot IA-3b: the names of the domains the agents serve (their attachments carry the domain's id)
  const { data: domains } = useQuery({ queryKey: ['domains'], queryFn: () => domainApi.getDomains().then((r) => r.data as Array<{ id: string; name: string }>) });
  const names = new Map((domains ?? []).map((d) => [d.id, d.name]));
  if (isLoading) return <p className="text-sm text-content-muted">{t('list.loading')}</p>;
  if (isError) return <p className="text-sm text-danger" role="alert">{t('errors.generic')}</p>;
  if (!agents?.length) return <p className="text-sm text-content-muted" data-testid="agents-empty">{t('list.empty')}</p>;
  return <ul className="space-y-2" data-testid="agents-list">{agents.map((a) => <AgentListItem key={a.id} agent={a} domainNames={names} />)}</ul>;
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
