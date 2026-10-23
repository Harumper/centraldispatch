// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF lot C — after « Remove the WAF », what it changed, said and kept on the page: the domains turned off, and the
 * Master's state — its env fingerprint includes the child's WAF, so a « recreate required » may follow (its page offers
 * the recreate); unreadable is said as unknown, never as « nothing to do ».
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon, InformationCircleIcon } from '@heroicons/react/24/outline';
import type { WafRemoval } from '../../hooks/useWafActions';

export default function WafRemovalNotice({ removal }: { removal: WafRemoval }) {
  const { t } = useTranslation('waf');
  const recreate = removal.master?.recreateRequired;
  const warn = recreate !== false && !!removal.master;
  const Icon = warn ? ExclamationTriangleIcon : InformationCircleIcon;
  return (
    <div role="status" data-testid="waf-removal-notice"
      className={`mb-6 flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${warn ? 'border-warning-border bg-warning-bg text-warning' : 'border-info-border bg-info-bg text-info'}`}>
      <Icon className="h-5 w-5 shrink-0" />
      <div className="min-w-0 space-y-1">
        <p>{removal.domains.length ? t('remove.noticeDomains', { count: removal.domains.length, names: removal.domains.join(', ') }) : t('remove.noticeNoDomain')}</p>
        {removal.master && recreate !== false && (
          <p data-testid="waf-removal-master">
            {t(recreate ? 'remove.masterRecreate' : 'remove.masterUnknown')}{' '}
            <Link to={`/containers/${removal.master.id}`} className="underline">{t('remove.openMaster')}</Link>
          </p>
        )}
      </div>
    </div>
  );
}
