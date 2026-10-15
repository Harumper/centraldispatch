// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 4 — the domains of a Dispatcher and their own WAF (on/off, mode, level, exclusions): the WAF is set
 * per domain (domain › WAF tab); this list is the Dispatcher-side overview of what its WAF container filters.
 */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { domainApi } from '../../services/api';
import type { Domain } from '../../types';

type WafDomain = Domain & { wafExclusions?: unknown[] };

export default function WafDomainsList({ instanceId }: { instanceId: string }) {
  const { t } = useTranslation(['waf', 'containers']);
  const domains = useQuery<WafDomain[]>({ queryKey: ['domains'], queryFn: () => domainApi.getDomains().then((r) => r.data) });
  const mine = (domains.data ?? []).filter((d) => d.traefikId === instanceId);
  if (domains.isLoading) return null;
  if (mine.length === 0) return <p className="p-6 text-sm text-content-secondary">{t('waf:domains.none')}</p>;
  return (
    <div className="p-6 space-y-3" data-testid="waf-domains">
      <p className="text-xs text-content-muted">{t('waf:domains.help')}</p>
      <ul className="divide-y divide-border">
        {mine.map((d) => (
          <li key={d.id} className="py-2 flex flex-wrap items-center justify-between gap-2" data-testid="waf-domain-row">
            <Link to={`/domains/${d.id}?tab=waf`} className="text-sm text-content-primary hover:text-link-hover">{d.name}</Link>
            {d.wafEnabled ? (
              <span className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className={`rounded px-2 py-0.5 ${d.wafMode === 'BLOCK' ? 'badge-danger' : 'badge-warning'}`}>{d.wafMode === 'BLOCK' ? t('containers:form.wafModeBlock') : t('containers:form.wafModeDetect')}</span>
                <span className="rounded px-2 py-0.5 badge-neutral">{d.wafLevel}</span>
                <span className="text-content-muted">{t('waf:domains.exclusions', { count: (d.wafExclusions ?? []).length })}</span>
              </span>
            ) : <span className="text-xs text-content-muted">{t('waf:domains.off')}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
