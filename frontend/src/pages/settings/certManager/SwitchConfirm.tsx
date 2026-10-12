// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2b — the explicit confirmation of a switch: what will happen, step by step, and — for enable —
 * the reminder of the steps the code does NOT check (a machine snapshot, the OVH/LE staging smoke test):
 * recalled, never claimed verified.
 */
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';

export default function SwitchConfirm({ direction, onConfirm, onCancel }: { direction: 'enable' | 'disable'; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useTranslation('certificates');
  const steps = t(`master.${direction}.steps`, { returnObjects: true }) as string[];
  return (
    <div role="dialog" aria-labelledby={`confirm-${direction}`} className="p-4 rounded-lg bg-surface-tertiary border border-yellow-500/40 space-y-3" data-testid={`confirm-${direction}`}>
      <h4 id={`confirm-${direction}`} className="font-medium text-content-primary">{t(`master.${direction}.confirmTitle`)}</h4>
      <ol className="list-decimal ps-5 space-y-1 text-sm text-content-secondary">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {direction === 'enable' && (
        <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30 text-sm text-yellow-200" data-testid="discipline-reminder">
          <p className="flex items-center gap-2 font-medium"><ExclamationTriangleIcon className="h-4 w-4" />{t('master.enable.reminderTitle')}</p>
          <ul className="list-disc ps-5 mt-1"><li>{t('master.enable.reminderSnapshot')}</li><li>{t('master.enable.reminderSmoke')}</li></ul>
          <p className="text-xs text-content-muted mt-1">{t('master.enable.reminderNote')}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onConfirm} className="px-4 py-2 bg-red-600 rounded-lg hover:bg-red-700 transition-colors text-white">{t(`master.${direction}.confirm`)}</button>
        <button type="button" onClick={onCancel} className="px-4 py-2 bg-surface-secondary rounded-lg hover:bg-surface-secondary/70 text-content-primary">{t('master.cancel')}</button>
      </div>
    </div>
  );
}
