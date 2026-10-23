// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The WAF overview's line for ONE domain, laid out IN THE COLUMNS of the overview grid (WAF_ROW_GRID, the header's
 * template): the name under DISPATCHER (indented), the toggle under WAF, mode under MODE and level under LEVEL — the
 * pre-brique-4 overview dropdowns (5335116^ WafDispatcherRow: same class, option order, labels; « — » while off) —
 * and Save / Cancel under ACTIONS. Same draft as the Domains tab (useWafDomainDraft): choose, then ONE Save = one PUT
 * = one hot reload. A guard reason spans the whole line below.
 */
import type { ReactNode, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon } from '@heroicons/react/24/outline';
import { useWafDomainDraft, LEVELS, LEVEL_KEY } from '../../hooks/useWafDomainDraft';
import type { Domain, WafLevel, WafMode } from '../../types';

/** The pre-brique-4 overview dropdown (5335116^ WafDispatcherRow SELECT_CLS), verbatim. */
const SELECT_CLS = 'w-full px-2 py-1 bg-surface-tertiary border border-border-secondary rounded text-xs text-content-primary disabled:opacity-50';
/** The pre-brique-4 overview switch track (5335116^ WafDispatcherRow), the 2 px knob offsets as 0.125rem; checked = the solid warning token. */
const SWITCH_CLS = "w-11 h-6 bg-surface-tertiary rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[0.125rem] after:left-[0.125rem] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-warning-solid";
const OFF = <span className="text-xs text-content-muted">—</span>;

interface Props {
  domain: Domain; instanceId: string; eligible: boolean; grid: string; onDirtyChange?: (dirty: boolean) => void;
  /** The name cell's content (default: the domain name); the cells between LEVEL and ACTIONS; full-width content under the line. */
  name?: ReactNode; middle?: ReactNode; below?: ReactNode;
  /** Form B — the single-domain bar: `lead` replaces the whole name cell (the Dispatcher), `actions` come before Save / Cancel. */
  lead?: ReactNode; actions?: ReactNode;
  testId?: string; id?: string; className?: string; liRef?: Ref<HTMLLIElement>; focused?: boolean;
  /** WAF lot A — the Dispatcher's WAF is suspended: this domain's mode is kept (it comes back on reactivation) but forced DetectionOnly now — said. */
  suspended?: boolean;
}

export default function WafDomainCells({ domain, instanceId, eligible, grid, onDirtyChange, name, middle, below, lead, actions, testId = 'waf-overview-domain', id, className = '', liRef, focused, suspended }: Props) {
  const { t } = useTranslation(['waf', 'domains', 'containers', 'common']);
  const d = useWafDomainDraft(domain, instanceId, eligible, onDirtyChange);
  return (
    <li ref={liRef} id={id} className={`${grid} items-start ${className}`} data-testid={testId} data-dirty={d.dirty || undefined} data-focused={focused || undefined}>
      {lead ?? (
        <span className="flex items-center gap-1.5 min-w-0 pl-6 pt-0.5 text-sm text-cyan-400 font-mono" data-col="dispatcher">
          <GlobeAltIcon className="h-3.5 w-3.5 flex-shrink-0 text-content-muted" /><span className="truncate">{name ?? domain.name}</span>
        </span>
      )}
      <span className="flex justify-center pt-0.5" data-col="waf">
        {/* The pre-brique-4 overview switch (5335116^), amber when on — offsets in rem */}
        <label className={`relative inline-flex items-center ${d.lockedOff || d.pending ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
          <input type="checkbox" checked={d.draft.on} disabled={d.lockedOff || d.pending} data-testid="waf-domain-toggle" role="switch" aria-checked={d.draft.on}
            aria-label={t('waf:domains.toggle', { name: domain.name })} onChange={(e) => d.set({ on: e.target.checked })} className="sr-only peer" />
          <div className={SWITCH_CLS} data-testid="waf-domain-switch" />
        </label>
      </span>
      <span className="pt-0.5" data-col="mode">
        {!d.draft.on ? <span data-testid="waf-domain-mode-off">{OFF}</span> : (
          <select value={d.draft.mode} disabled={d.settingsOff} className={SELECT_CLS} aria-label={t('containers:waf.mode')} data-testid="waf-domain-mode"
            onChange={(e) => d.set({ mode: e.target.value as WafMode })}>
            <option value="BLOCK">{t('waf:overview.modeBlock')}</option>
            <option value="DETECT">{t('waf:overview.modeDetect')}</option>
          </select>
        )}
        {d.draft.on && suspended && <span className="mt-1 inline-block rounded px-2 py-0.5 text-xs badge-warning" data-testid="waf-domain-forced" title={t('waf:suspend.forcedHint')}>{t('waf:suspend.forced')}</span>}
      </span>
      <span className="pt-0.5" data-col="level">
        {!d.draft.on ? OFF : (
          <select value={d.draft.level} disabled={d.settingsOff} className={SELECT_CLS} aria-label={t('containers:waf.paranoiaLevel')} data-testid="waf-domain-level"
            onChange={(e) => d.set({ level: e.target.value as WafLevel })}>
            {LEVELS.map((l) => <option key={l} value={l}>{t(`containers:form.${LEVEL_KEY[l]}`)}</option>)}
          </select>
        )}
      </span>
      {middle}
      <span className="flex justify-end items-start gap-1.5" data-col="actions">
        {actions}
        {d.dirty && (<>
          <button type="button" disabled={d.pending} onClick={d.reset} data-testid="waf-domain-cancel" className="px-2 py-1 text-xs text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
          <button type="button" disabled={d.pending} onClick={d.apply} data-testid="waf-domain-save"
            className="px-3 py-1 bg-primary-700 hover:bg-primary-800 text-white rounded-lg text-xs disabled:opacity-50">{d.pending ? t('common:saving') : t('common:save')}</button>
        </>)}
      </span>
      {d.showTerminates && <p className="col-span-full pl-6 text-xs text-warning" data-testid="waf-domain-terminates">{t('domains:waf.terminates')}</p>}
      {below}
    </li>
  );
}
