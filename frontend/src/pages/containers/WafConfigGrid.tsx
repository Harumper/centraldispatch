// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { TraefikInstance } from '../../types';

interface WafConfigGridProps {
  instance: TraefikInstance;
  /** Actual Docker network from getWafStatus (null/undefined when no container). */
  network?: string | null;
}

/**
 * The Dispatcher's WAF container: network and backend. Brique 4: mode and paranoia level are set PER DOMAIN
 * (WAF page › Domains tab) — said here, never shown from the pre-brique-4 Dispatcher values.
 */
export default function WafConfigGrid({ instance, network }: WafConfigGridProps) {
  const { t } = useTranslation(['containers', 'waf']);
  const httpEntryPoint = instance.entryPoints?.find(ep => ep.routingMode === 'HTTP');
  return (
    <div className="space-y-4">
      <p className="text-sm text-content-secondary" data-testid="waf-per-domain-note">{t('waf:overview.perDomainHelp')}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {network && (
          <div className="bg-surface-tertiary rounded-lg p-3">
            <div className="text-xs text-content-muted mb-1">{t('containers:waf.network')}</div>
            {/* C3: the ACTUAL network from docker inspect (getWafStatus). */}
            <div className="text-sm text-content-secondary font-mono">{network}</div>
            <p className="text-xs text-content-muted mt-1">{t('containers:waf.controlNetwork')}</p>
          </div>
        )}
        {httpEntryPoint && (
          <div className="bg-surface-tertiary rounded-lg p-3">
            <div className="text-xs text-content-muted mb-1">{t('containers:waf.backend')}</div>
            <div className="text-sm text-content-secondary font-mono truncate">{instance.containerName}:{httpEntryPoint.port}</div>
            <p className="text-xs text-content-muted mt-1">{t('containers:waf.proxiedToDispatcher')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
