// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon, ArrowPathIcon } from '@heroicons/react/24/outline';

interface WafRoutingErrorBannerProps {
  /** Backend error message from the 502 MASTER_ROUTING_NOT_APPLIED body. */
  message: string;
  onRetry: () => void;
  retryPending: boolean;
}

/**
 * PERSISTENT degraded-security banner: the WAF container runs but the Master
 * still routes traffic directly (route flip failed) — the WAF filters
 * NOTHING. Not a toast on purpose: this state must stay visible until a
 * redeploy flips the route. Shared by the /waf rows (C5) and the drawer (C6).
 */
export default function WafRoutingErrorBanner({ message, onRetry, retryPending }: WafRoutingErrorBannerProps) {
  const { t } = useTranslation('waf');

  return (
    <div className="flex items-start justify-between gap-4 bg-red-500/10 border border-red-500/40 rounded-lg p-3">
      <div className="flex items-start gap-2 min-w-0">
        <ExclamationTriangleIcon className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-red-300">{t('banner.title')}</p>
          <p className="text-xs text-red-300/80 mt-0.5 break-words">{message}</p>
        </div>
      </div>
      <button onClick={onRetry} disabled={retryPending}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm flex-shrink-0 disabled:opacity-50 transition-colors">
        <ArrowPathIcon className={`h-4 w-4 ${retryPending ? 'animate-spin' : ''}`} />
        {t('banner.retry')}
      </button>
    </div>
  );
}
