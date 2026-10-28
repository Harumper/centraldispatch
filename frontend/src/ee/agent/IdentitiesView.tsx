// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * « Machine identities » — a tab of the TLS / SSL page (lot NAV-1: /certificates?view=identities; it was the top-level
 * /agents page, which now redirects here). ADMIN only: the tab is offered by Certificates.tsx under the same rule as
 * the former menu entry (agentsNavVisible), and the API it reads (settings:read) is refused to every delegated account.
 * ONE umbrella, the broker's machine identities (CertConsumer in the code); the agent is ONE kind:
 *  1. the certificate agents (AGENT_ENABLED) — the kind that installs certificates on a backend: health, version, what
 *     each serves → its page /agents/:id;
 *  2. every DNS-01 broker identity (DELEGATION_ENABLED) — agents, Dispatchers, standby hosts, DNS-01 clients — with the
 *     broker's refusals: CertConsumersSection, as is (its only home since lot NAV-2).
 * An agent enrolls from its backend's page (tab « Certificate agent », command `cd-agent register`): no « add » here.
 */
import { Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { useAuthStore } from '../../stores/authStore';
import { useFeatures } from '../../hooks/useFeatures';
import { eeLazy } from '../../eeModules';
import { agentApi } from './agentApi';
import AgentListItem from './AgentListItem';

const CertConsumersSection = eeLazy('delegation', 'CertConsumersSection');

function AgentList() {
  const { t } = useTranslation('agent');
  const { data: agents, isLoading, isError } = useQuery({ queryKey: ['agents'], queryFn: agentApi.list, refetchInterval: 30_000 });
  if (isLoading) return <p className="text-sm text-content-muted">{t('list.loading')}</p>;
  if (isError) return <p className="text-sm text-danger" role="alert">{t('errors.generic')}</p>;
  if (!agents?.length) return <p className="text-sm text-content-muted" data-testid="agents-empty">{t('list.empty')}</p>;
  return <ul className="space-y-2" data-testid="agents-list">{agents.map((a) => <AgentListItem key={a.id} agent={a} />)}</ul>;
}

export default function IdentitiesView() {
  const { t } = useTranslation('agent');
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const features = useFeatures();
  return (
    <div data-testid="identities-view">
      <p className="text-sm text-content-secondary mb-6">{t('list.subtitle')}</p>
      {!isAdmin ? <p className="text-sm text-warning" data-testid="agents-admin-only">{t('list.adminOnly')}</p> : (
        <div className="space-y-10">
          {features.agent && (
            <section className="space-y-3" data-testid="agents-section">
              {/* the same heading as the broker identities' section below: two sections of one page */}
              <h2 className="text-lg font-semibold text-content-primary flex items-center gap-2"><ShieldCheckIcon className="h-5 w-5 text-cat-agent" />{t('list.agents')}</h2>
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
