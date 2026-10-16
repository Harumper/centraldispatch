// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Brique 4-bis — the WAF of THIS domain, READ ONLY: on/off, mode, level and its number of exclusions (same source as
 * the generator: GET /domains/:id/waf). The WAF is managed on its Dispatcher's WAF page — the button opens it on this
 * domain's row. One management page per subject; the domain view only consults.
 */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import { domainApi } from '../../services/api';
import type { Domain, WafExclusion, WafLevel, WafMode } from '../../types';

interface DomainWaf { wafEnabled: boolean; wafMode: WafMode; wafLevel: WafLevel; wafExclusions?: WafExclusion[]; traefik: { id: string; name: string; role: string; parentId: string | null } | null }
const LEVEL_KEY: Record<WafLevel, string> = { LOW: 'wafLevelLow', MEDIUM: 'wafLevelMedium', HIGH: 'wafLevelHigh', PARANOID: 'wafLevelParanoid' };

export default function DomainWafTab({ domain }: { domain: Domain }) {
  const { t } = useTranslation(['domains', 'waf', 'containers', 'common']);
  const waf = useQuery<DomainWaf>({ queryKey: ['domain-waf', domain.id], queryFn: () => domainApi.getWaf(domain.id).then((r) => r.data) });
  if (waf.isLoading || !waf.data) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;
  const d = waf.data;
  const eligible = d.traefik?.role === 'DISPATCHER' && !!d.traefik.parentId;

  return (
    <div className="space-y-4" data-testid="domain-waf">
      <div>
        <h4 className="text-sm font-semibold text-content-primary">{t('domains:waf.title')}</h4>
        <p className="text-xs text-content-muted">{t('domains:waf.scope')}</p>
      </div>
      <p className="flex flex-wrap items-center gap-1.5 text-sm" data-testid="domain-waf-summary">
        {d.wafEnabled ? (<>
          <span className="rounded px-2 py-0.5 text-xs badge-success">{t('domains:waf.on')}</span>
          <span className={`rounded px-2 py-0.5 text-xs ${d.wafMode === 'BLOCK' ? 'badge-danger' : 'badge-warning'}`}>{d.wafMode === 'BLOCK' ? t('containers:form.wafModeBlock') : t('containers:form.wafModeDetect')}</span>
          <span className="rounded px-2 py-0.5 text-xs badge-neutral">{t(`containers:form.${LEVEL_KEY[d.wafLevel]}`)}</span>
          {/* Hidden from a delegated client (scopeRedact): no count then, never a guessed « 0 ». */}
          {d.wafExclusions && <span className="text-xs text-content-muted">{t('waf:domains.exclusions', { count: d.wafExclusions.length })}</span>}
        </>) : <span className="rounded px-2 py-0.5 text-xs badge-neutral">{t('waf:domains.off')}</span>}
      </p>
      {eligible && d.traefik ? (
        <div className="space-y-2">
          <p className="text-xs text-content-muted">{t('domains:waf.managedOnWafPage', { name: d.traefik.name })}</p>
          <Link to={`/waf/${d.traefik.id}?tab=domains&domain=${domain.id}`} data-testid="domain-waf-manage"
            className="inline-flex items-center gap-1 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm transition-colors">
            {t('domains:waf.manage')} <ArrowTopRightOnSquareIcon className="h-4 w-4" />
          </Link>
        </div>
      ) : <p className="text-xs text-content-secondary" data-testid="domain-waf-ineligible">{t('domains:waf.needsInternalDispatcher')}</p>}
    </div>
  );
}
