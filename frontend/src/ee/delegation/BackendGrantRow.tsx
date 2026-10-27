// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** P1 v2-c — one granted backend of an operator: name / host (a NAME host flagged), its mode, its port range, remove. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { MODES, rowError, type GrantRow } from './backendGrantModel';

const input = 'px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

/** `extra`: badges after the host; `action`: replaces the remove button (a proposal's « Grant »). */
export default function BackendGrantRow({ row, onChange, onRemove, sharedWith = 0, extra, action }: {
  row: GrantRow; onChange: (patch: Partial<GrantRow>) => void; onRemove?: () => void; sharedWith?: number; extra?: ReactNode; action?: ReactNode;
}) {
  const { t } = useTranslation('delegation');
  const error = rowError(row);
  return (
    <li className="p-3 rounded-lg border border-border-secondary space-y-2" data-testid="backend-grant-row">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-content-primary">{row.name}</span>
        <span className="text-xs font-mono text-content-muted">{row.host}</span>
        {row.hostIsName && <span className="text-xs px-2 py-0.5 rounded badge-warning" title={t('backendGrants.hostIsNameHint')} data-testid="grant-host-name">{t('backendGrants.hostIsName')}</span>}
        {extra}
        {action ?? <button type="button" onClick={onRemove} aria-label={t('backendGrants.remove')} className="ml-auto p-1.5 text-danger hover:bg-danger-bg rounded-lg"><XMarkIcon className="h-4 w-4" /></button>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select value={row.mode} onChange={(e) => onChange({ mode: e.target.value as GrantRow['mode'] })} className={input} aria-label={t('backendGrants.modeLabel')}>
          {MODES.map((m) => <option key={m} value={m}>{t(`backendGrants.mode.${m}`)}</option>)}
        </select>
        {row.mode !== 'LOCKED' && (
          <div className="flex w-full sm:w-auto items-center gap-2 min-w-0">
            <input type="number" min={1} max={65535} value={row.portStart} onChange={(e) => onChange({ portStart: e.target.value })} placeholder={t('backendGrants.portStartShort')} aria-label={t('backendGrants.portStart')} className={`${input} min-w-0 flex-1 sm:flex-none sm:w-40`} />
            <span className="text-content-muted">–</span>
            <input type="number" min={1} max={65535} value={row.portEnd} onChange={(e) => onChange({ portEnd: e.target.value })} placeholder={t('backendGrants.portEndShort')} aria-label={t('backendGrants.portEnd')} className={`${input} min-w-0 flex-1 sm:flex-none sm:w-40`} />
          </div>
        )}
      </div>
      <p className="text-xs text-content-muted">{t(`backendGrants.modeHint.${row.mode}`)}</p>
      {sharedWith > 0 && row.mode === 'FULL' && (
        <p className="text-xs text-warning" data-testid="grant-shared-hint">{t('backendGrants.sharedHint', { count: sharedWith })}</p>
      )}
      {error && <p className="text-xs text-danger" role="alert">{t(`backendGrants.${error}`)}</p>}
    </li>
  );
}
