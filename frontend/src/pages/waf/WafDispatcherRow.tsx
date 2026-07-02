import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon, ServerStackIcon, XCircleIcon, DocumentTextIcon } from '@heroicons/react/24/outline';
import type { UseQueryResult } from '@tanstack/react-query';
import WafStatusBadge from '../containers/WafStatusBadge';
import { getWafModeColor } from '../containers/StatusBadge';
import type { WafStatusData } from '../../hooks/useWafStatus';
import type { TraefikInstance } from '../../types';

interface WafDispatcherRowProps {
  instance: TraefikInstance;
  statusQuery?: UseQueryResult<WafStatusData>;
}

const LEVEL_KEY: Record<string, string> = {
  LOW: 'wafLevelLow', MEDIUM: 'wafLevelMedium', HIGH: 'wafLevelHigh', PARANOID: 'wafLevelParanoid',
};

/**
 * One dispatcher row of the /waf overview (C4, read-only). The WAF is
 * per-dispatcher: domains are listed as indented sub-rows WITHOUT their own
 * toggle — the UI never pretends to protect a single domain in isolation.
 * The toggle is displayed but inert until C5 (no half-wired actions).
 */
export default function WafDispatcherRow({ instance, statusQuery }: WafDispatcherRowProps) {
  const { t } = useTranslation(['waf', 'containers']);
  const domains = instance.domains || [];

  return (
    <div className="grid grid-cols-[minmax(0,2fr)_80px_110px_130px_150px_70px] gap-3 items-start px-5 py-4 border-b border-border/50 last:border-b-0 hover:bg-surface-tertiary/40 transition-colors">
      {/* Dispatcher + domain sub-rows */}
      <div className="min-w-0">
        <Link to={`/containers/${instance.id}`} className="flex items-center gap-2 text-content-primary font-medium hover:text-primary-400 transition-colors">
          <ServerStackIcon className="h-4 w-4 text-content-secondary flex-shrink-0" />
          <span className="truncate">{instance.name}</span>
        </Link>
        {domains.length > 0 ? (
          <div className="mt-1.5 space-y-1">
            {domains.map(d => (
              <div key={d.id} className="flex items-center gap-1.5 pl-6 text-sm text-cyan-400 font-mono">
                <GlobeAltIcon className="h-3.5 w-3.5 flex-shrink-0 text-content-muted" />
                <span className="truncate">{d.name}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="pl-6 mt-1 text-xs text-content-muted">{t('waf:overview.noDomains')}</p>
        )}
      </div>

      {/* Toggle — read-only in C4, wired in C5 */}
      <div className="flex justify-center pt-0.5" title={t('waf:overview.toggleReadOnly')}>
        <label className="relative inline-flex items-center cursor-not-allowed opacity-60">
          <input type="checkbox" checked={instance.wafEnabled} disabled readOnly className="sr-only peer" />
          <div className="w-11 h-6 bg-surface-tertiary rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600" />
        </label>
      </div>

      {/* Mode */}
      <div className="pt-0.5">
        {instance.wafEnabled ? (
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${getWafModeColor(instance.wafMode)}`}>
            {instance.wafMode === 'BLOCK'
              ? <><XCircleIcon className="h-3 w-3" />{t('waf:overview.modeBlock')}</>
              : <><DocumentTextIcon className="h-3 w-3" />{t('waf:overview.modeDetect')}</>}
          </span>
        ) : <span className="text-xs text-content-muted">—</span>}
      </div>

      {/* Level */}
      <div className="pt-1 text-xs text-content-secondary">
        {instance.wafEnabled ? t(`containers:form.${LEVEL_KEY[instance.wafLevel] || 'wafLevelMedium'}`) : '—'}
      </div>

      {/* Real runtime state */}
      <div className="pt-0.5">
        {instance.wafEnabled && statusQuery ? (
          <WafStatusBadge isLoading={statusQuery.isLoading} isError={statusQuery.isError} status={statusQuery.data?.status} />
        ) : (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-gray-500/20 text-gray-400">
            {t('waf:overview.inactive')}
          </span>
        )}
      </div>

      {/* Routes */}
      <div className="pt-1 text-sm text-content-secondary text-center">
        {statusQuery?.data?.routesTotal ?? '—'}
      </div>
    </div>
  );
}
