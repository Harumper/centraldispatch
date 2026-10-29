// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T1 — the « agent » mark next to a domain's Termination pill: shown when at least one deployment covers the
 * domain. Read-only and DERIVED — never a termination state (where TLS ends is still the Master or the Dispatcher).
 */
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { useDomainCoverage } from './useDomainCoverage';

export default function AgentCoverageMark({ domainId }: { domainId: string }) {
  const { t } = useTranslation('agent');
  const covering = useDomainCoverage(domainId);
  if (!covering.length) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded badge-info border border-info-border" title={t('coverage.markTitle')} data-testid="tls-termination-agent" data-count={covering.length}>
      <ShieldCheckIcon className="h-3.5 w-3.5" aria-hidden="true" />{t('coverage.mark')}
    </span>
  );
}
