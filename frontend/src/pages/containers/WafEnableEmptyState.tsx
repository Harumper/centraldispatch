// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import WafDomainsList from '../waf/WafDomainsList';

interface WafEnableEmptyStateProps {
  instanceId: string;
  eligible: boolean;
  onEnabled?: () => void;
}

/**
 * No domain of this Dispatcher has its WAF on (so no container). Brique 4-bis: the WAF is enabled PER DOMAIN, right
 * here (the domains table below); the container is created with the first WAF domain, automatically.
 */
export default function WafEnableEmptyState({ instanceId, eligible }: WafEnableEmptyStateProps) {
  const { t } = useTranslation('waf');
  return (
    <div data-testid="waf-empty">
      {/* Compact: a small shield and one line, the domains table right under it (no full-height empty block) */}
      <div className="flex items-start gap-3 px-5 pt-5">
        <ShieldCheckIcon className="h-6 w-6 flex-shrink-0 text-content-muted" />
        <div>
          <h3 className="text-sm font-semibold text-content-primary">{t('overview.emptyTitle')}</h3>
          <p className="text-xs text-content-secondary">{t('overview.emptyText')}</p>
        </div>
      </div>
      <WafDomainsList instanceId={instanceId} eligible={eligible} />
    </div>
  );
}
