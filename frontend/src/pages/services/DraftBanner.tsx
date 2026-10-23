// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * "Resume your draft?" banner of the service wizard (Q3). Presentational only — the
 * draft snapshot, useStepSettle and the next/submit button guards stay in ServiceNew.
 */
import { useTranslation } from 'react-i18next';
import { XCircleIcon } from '@heroicons/react/24/outline';

export default function DraftBanner({ onResume, onDiscard }: { onResume: () => void; onDiscard: () => void }) {
  const { t } = useTranslation(['services']);
  return (
        
          <div className="mb-6 p-4 bg-warning-bg border border-warning-border rounded-lg flex items-center justify-between gap-4">
            <div className="text-sm text-content-primary">
              {t('services:newPage.draftBanner')}
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button onClick={onResume}
                className="px-3 py-1.5 bg-warning-bg hover:bg-warning-border rounded text-sm text-warning">
                {t('services:newPage.resumeDraft')}
              </button>
              <button onClick={onDiscard}
                className="p-1.5 text-content-secondary hover:text-content-primary" aria-label={t('services:newPage.discardDraft')}>
                <XCircleIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
  );
}
