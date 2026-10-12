// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Lot UI-4a — a consumer's secret, shown ONCE (creation, rotation): copy it now, it is never shown again (stored hashed). */
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { copyText } from '../../lib/clipboard';
import type { ConsumerSecret } from './delegationApi';

export default function SecretOnce({ secret, onDone }: { secret: ConsumerSecret; onDone: () => void }) {
  const { t } = useTranslation('delegation');
  const ref = useRef<HTMLElement>(null);
  return (
    <div role="alert" className="p-4 rounded-lg bg-yellow-500/10 border border-yellow-500/40 space-y-2" data-testid="consumer-secret">
      <p className="flex items-center gap-2 text-sm font-medium text-yellow-200"><ExclamationTriangleIcon className="h-4 w-4" />{t('consumers.secretOnce')}</p>
      <p className="text-xs text-content-secondary">{t('consumers.username')} <code className="text-content-primary break-all">{secret.username}</code></p>
      <p className="text-xs text-content-secondary">{t('consumers.secret')} <code ref={ref} className="text-content-primary break-all" data-testid="consumer-secret-value">{secret.password}</code></p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="px-3 py-1 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg" onClick={() => copyText(secret.password, t('consumers.copied'), ref.current)}>{t('consumers.copy')}</button>
        <button type="button" className="px-3 py-1 text-sm bg-surface-tertiary text-content-primary rounded-lg" onClick={onDone}>{t('consumers.secretDone')}</button>
      </div>
    </div>
  );
}
