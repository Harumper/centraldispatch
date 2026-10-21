// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF list, form B — the domains with NO Master → internal Dispatcher hop (served by a Master, by a Dispatcher without
 * a Master, by nothing): a WAF is impossible for them by construction, not by a setting. Folded at the bottom,
 * informative — each with its reason and a link to its TLS page. They were absent from the list before.
 */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { domainApi } from '../../services/api';
import { wafImpossible } from '../../lib/wafEligibility';
import { tlsDomainPath } from '../../lib/tlsLinks';
import type { Domain, TraefikInstance } from '../../types/models';

export default function WafImpossibleSection({ instances }: { instances: readonly TraefikInstance[] }) {
  const { t } = useTranslation('waf');
  const { data: domains } = useQuery<Domain[]>({ queryKey: ['domains'], queryFn: () => domainApi.getDomains().then((r) => r.data) });
  const rows = (domains ?? []).map((d) => ({ d, why: wafImpossible(d, instances) })).filter((r) => r.why).sort((a, b) => a.d.name.localeCompare(b.d.name));
  if (rows.length === 0) return null;
  return (
    <details className="mt-6 bg-surface-secondary rounded-xl border border-border" data-testid="waf-impossible">
      <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-content-secondary hover:text-content-primary">{t('overview.impossible.title', { count: rows.length })}</summary>
      <div className="px-5 pb-5 space-y-3">
        <p className="text-xs text-content-muted">{t('overview.impossible.help')}</p>
        <ul className="space-y-2">
          {rows.map(({ d, why }) => (
            <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="waf-impossible-line" data-reason={why!.kind}>
              <span className="font-mono text-content-secondary">{d.name}</span>
              <span className="text-xs text-content-muted flex-1 min-w-0">{why!.kind === 'unassigned' ? t('overview.impossible.unassigned') : t(`overview.impossible.${why!.kind}`, { name: why!.instance })}</span>
              <Link to={tlsDomainPath(d.id)} className="text-xs text-link hover:text-link-hover whitespace-nowrap">{t('overview.impossible.open')}</Link>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
