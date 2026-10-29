// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T1 — in a domain's Termination tab: the deployment(s) covering it (agent, backend, names served, state). READ-ONLY:
 * no attach button (lot T3), no termination change — the agent installs a certificate on a backend, the public TLS
 * still ends where the section below says. Derived from the deployments' names — provisional until lot T2.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { HEALTH_STYLE } from './agentApi';
import { useDomainCoverage } from './useDomainCoverage';

export default function DomainAgentCoverage({ domainId }: { domainId: string }) {
  const { t } = useTranslation('agent');
  const covering = useDomainCoverage(domainId);
  if (!covering.length) return null;
  return (
    <div className="space-y-2 rounded-lg border border-border bg-surface-tertiary/50 px-4 py-3" data-testid="tls-agent-coverage">
      <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-content-primary">
        <ShieldCheckIcon className="h-5 w-5 text-link" aria-hidden="true" />{t('coverage.title')}
      </div>
      <p className="text-xs text-content-muted">{t('coverage.help')}</p>
      <ul className="space-y-1.5">
        {covering.map((c) => (
          <li key={c.deploymentId} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-testid="tls-agent-coverage-row">
            <Link to={`/agents/${c.agent.id}`} className="font-medium text-link hover:text-link-hover break-all">{c.agent.name}</Link>
            <span className={`text-xs px-2 py-0.5 rounded ${HEALTH_STYLE[c.agent.health]}`}>{t(`health.${c.agent.health}`)}</span>
            {c.backend && <span className="text-xs text-content-secondary">{t('coverage.backend', { name: c.backend.name })}</span>}
            <span className="text-xs text-content-muted break-all">{c.names.join(', ')}</span>
            <span className="text-xs text-content-muted">· {c.lastInstalledAt ? t('coverage.installed') : t('coverage.notInstalled')}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-content-muted italic">{t('coverage.provisional')}</p>
    </div>
  );
}
