// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-2a — renewals failing, in view: how many, the first one's error and next attempt, one click to list them. */
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type { CertManagerStatus } from '../../services/certManagerApi';
import { formatDateTime } from '../../utils/formatDate';

export default function FailingBanner({ status, onShow }: { status: CertManagerStatus | undefined; onShow: () => void }) {
  const { t } = useTranslation('certificates');
  const h = status?.state?.summary;
  const failing = h?.failing ?? [];
  if (!failing.length) return null;
  return (
    <div className="p-4 rounded-lg bg-red-500/10 border border-danger-border flex flex-wrap items-start gap-3" role="status" data-testid="failing-banner">
      <ExclamationTriangleIcon className="h-5 w-5 text-red-400 flex-shrink-0" />
      <div className="flex-1 min-w-0 space-y-1 text-sm">
        <p className="text-red-200 font-medium">{t('failing.count', { count: failing.length })}</p>
        {failing[0]?.lastError && <p className="text-xs text-danger [overflow-wrap:anywhere]">{failing[0].names} — {failing[0].lastError}</p>}
        {failing[0]?.nextAttemptAt && <p className="text-xs text-content-muted">{t('detail.nextAttempt', { at: formatDateTime(failing[0].nextAttemptAt) })}</p>}
      </div>
      <button type="button" onClick={onShow} className="px-3 py-1 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg">{t('failing.show')}</button>
    </div>
  );
}
