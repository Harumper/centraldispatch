// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { WafStatusData } from '../../hooks/useWafStatus';

interface WafStatusBadgeProps {
  isLoading: boolean;
  isError: boolean;
  status?: WafStatusData['status'];
}

const CHIP = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium';

/**
 * Runtime WAF state chip, fed by useWafStatus (real docker inspect) — replaces
 * the old badge derived from wafContainerName presence, which showed a crashed
 * WAF as "Running" (C3).
 */
export default function WafStatusBadge({ isLoading, isError, status }: WafStatusBadgeProps) {
  const { t } = useTranslation('containers');

  if (isLoading) {
    return (
      <span className={`${CHIP} bg-neutral-bg text-content-secondary`}>
        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-pulse" />
        {t('waf.statusChecking')}
      </span>
    );
  }
  if (isError) {
    return (
      <span className={`${CHIP} bg-orange-500/20 text-orange-400`}>{t('waf.statusUnknown')}</span>
    );
  }
  switch (status) {
    case 'RUNNING':
      return (
        <span className={`${CHIP} bg-success-bg text-green-400`}>
          <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
          {t('waf.statusRunning')}
        </span>
      );
    case 'STOPPED':
      return <span className={`${CHIP} bg-orange-500/20 text-orange-400`}>{t('waf.statusStopped')}</span>;
    case 'NOT_FOUND':
      return <span className={`${CHIP} bg-danger-bg text-red-400`}>{t('waf.statusNotFound')}</span>;
    default:
      return <span className={`${CHIP} bg-neutral-bg text-content-secondary`}>{t('waf.statusNotDeployed')}</span>;
  }
}
