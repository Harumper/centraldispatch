// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { BTN_PRIMARY } from '../../lib/ui';

/**
 * Settings socle — THE save bar (TlsAxisA's): tied to ITS card (stuck to the bottom of a SettingsSection, p-6), says
 * when something is unsaved; Reset and Save act only then. It calls the page's own save — the payload is the page's.
 */
export default function SaveBar({ dirty, pending, onReset, onSave, disabled, testId }: {
  dirty: boolean; pending?: boolean; onReset: () => void; onSave: () => void; disabled?: boolean; testId?: string;
}) {
  const { t } = useTranslation(['settings', 'common']);
  return (
    <div className="sticky bottom-0 z-10 -mx-6 -mb-6 mt-2 flex flex-wrap items-center justify-end gap-3 rounded-b-xl border-t border-border bg-surface-secondary/95 px-6 py-3 backdrop-blur" data-testid={testId ?? 'settings-save-bar'}>
      {dirty && <span className="mr-auto text-sm text-content-secondary">{t('settings:unsaved')}</span>}
      <button type="button" onClick={onReset} disabled={!dirty || pending} className="px-3 py-1.5 text-sm text-content-secondary hover:text-content-primary disabled:opacity-50">{t('settings:reset')}</button>
      <button type="button" onClick={onSave} disabled={!dirty || pending || disabled} className={`${BTN_PRIMARY} text-sm`}>{pending ? t('common:saving') : t('common:save')}</button>
    </div>
  );
}
