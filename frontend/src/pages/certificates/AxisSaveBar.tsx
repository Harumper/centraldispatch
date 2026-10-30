// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot IA-1a — THE save bar of a domain's TLS draft, below the tabs: the Certificate and Termination tabs share ONE draft
 * (useAxisAForm, owned by the page), so ONE bar saves what changed in either — the same single PUT /domains/:id as before
 * (only the changed fields: nothing of the other tab is ever overwritten). Shown while there is something to save.
 */
import { useTranslation } from 'react-i18next';
import type { AxisAForm } from './useAxisAForm';

export default function AxisSaveBar({ f }: { f: AxisAForm }) {
  const { t } = useTranslation(['certificates', 'common']);
  if (!f.dirty) return null;
  return (
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-border bg-surface-secondary/95 px-6 py-3 backdrop-blur" data-testid="axis-a-bar">
      <span className="mr-auto text-sm text-content-secondary">{t('certificates:house.axisA.unsaved')}</span>
      <button type="button" onClick={f.reset} disabled={f.save.isPending} className="px-3 py-1.5 text-sm text-content-secondary hover:text-content-primary" data-testid="tls-axis-cancel">{t('common:cancel')}</button>
      <button type="button" onClick={() => f.save.mutate()} disabled={f.save.isPending} className="px-4 py-2 bg-primary-700 hover:bg-primary-800 text-white rounded-lg text-sm disabled:opacity-50" data-testid="tls-axis-save">
        {f.save.isPending ? t('common:saving') : t('common:save')}
      </button>
    </div>
  );
}
