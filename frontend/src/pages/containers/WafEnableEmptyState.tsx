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
    <div className="py-10" data-testid="waf-empty">
      <div className="text-center">
        <ShieldCheckIcon className="h-16 w-16 text-content-muted mx-auto mb-4" />
        <h3 className="text-lg font-medium text-content-primary mb-2">{t('overview.emptyTitle')}</h3>
        <p className="text-content-secondary max-w-md mx-auto">{t('overview.emptyText')}</p>
      </div>
      <WafDomainsList instanceId={instanceId} eligible={eligible} />
    </div>
  );
}
