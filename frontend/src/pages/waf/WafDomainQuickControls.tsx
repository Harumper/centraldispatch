// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The quick WAF controls of ONE domain — on/off, mode (Detection · Blocking), level (LOW · MEDIUM · HIGH · PARANOID),
 * as segmented buttons — shared by the WAF overview and the Dispatcher's Domains tab (one implementation). A click
 * only SELECTS; « Save » sends ONE PUT /domains/:id/waf with what changed → one hot reload (brique 4-ter), never one
 * per click. The server's guards are mirrored: not behind a Master (`eligible`), TLS ended at the Dispatcher.
 * `variant="select"` (the WAF overview): mode and level as the pre-brique-4 overview's dropdowns — the same class,
 * option order and labels, the old column widths (110 px / 130 px, in rem), « — » while off; `segmented` (default) elsewhere.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SegmentedControl from '../../components/SegmentedControl';
import { useDomainWafSave, type DomainWafPatch } from '../../hooks/useDomainWafSave';
import type { Domain, WafLevel, WafMode } from '../../types';

const LEVELS: WafLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'PARANOID'];
const LEVEL_KEY: Record<WafLevel, string> = { LOW: 'wafLevelLow', MEDIUM: 'wafLevelMedium', HIGH: 'wafLevelHigh', PARANOID: 'wafLevelParanoid' };
/** The pre-brique-4 overview dropdown (5335116^ WafDispatcherRow SELECT_CLS), verbatim. */
const SELECT_CLS = 'w-full px-2 py-1 bg-surface-tertiary border border-border-secondary rounded text-xs text-content-primary disabled:opacity-50';

interface Props { domain: Domain; instanceId: string; eligible: boolean; onDirtyChange?: (dirty: boolean) => void; variant?: 'segmented' | 'select' }

export default function WafDomainQuickControls({ domain, instanceId, eligible, onDirtyChange, variant = 'segmented' }: Props) {
  const { t } = useTranslation(['waf', 'domains', 'containers', 'common']);
  const save = useDomainWafSave(domain.id, instanceId);
  const base = { on: !!domain.wafEnabled, mode: (domain.wafMode ?? 'DETECT') as WafMode, level: (domain.wafLevel ?? 'LOW') as WafLevel };
  const [draft, setDraft] = useState(base);
  useEffect(() => { setDraft(base); }, [base.on, base.mode, base.level]); // eslint-disable-line react-hooks/exhaustive-deps -- reset to what the server now says
  const patch: DomainWafPatch = {};
  if (draft.on !== base.on) patch.wafEnabled = draft.on;
  if (draft.mode !== base.mode) patch.wafMode = draft.mode;
  if (draft.level !== base.level) patch.wafLevel = draft.level;
  const dirty = Object.keys(patch).length > 0;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  const terminates = domain.tlsTermination === 'DISPATCHER' || domain.tlsTerminationActive === 'DISPATCHER';
  const lockedOff = !eligible || (terminates && !base.on);
  const settingsOff = !eligible || !draft.on || save.isPending;

  return (
    <div className="space-y-1" data-testid="waf-quick" data-dirty={dirty || undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs text-content-secondary">
          <input type="checkbox" checked={draft.on} disabled={lockedOff || save.isPending} data-testid="waf-domain-toggle"
            aria-label={t('waf:domains.toggle', { name: domain.name })} onChange={(e) => setDraft({ ...draft, on: e.target.checked })} className="rounded border-border-secondary" />
          {draft.on ? t('waf:quick.on') : t('waf:domains.off')}
        </label>
        {variant === 'select' ? (<>
          <span className="w-[6.875rem]">
            {!draft.on ? <span className="text-xs text-content-muted" data-testid="waf-domain-mode-off">—</span> : <select value={draft.mode} disabled={settingsOff} className={SELECT_CLS} aria-label={t('containers:waf.mode')} data-testid="waf-domain-mode"
              onChange={(e) => setDraft({ ...draft, mode: e.target.value as WafMode })}>
              <option value="BLOCK">{t('waf:overview.modeBlock')}</option>
              <option value="DETECT">{t('waf:overview.modeDetect')}</option>
            </select>}
          </span>
          <span className="w-[8.125rem]">
            {!draft.on ? <span className="text-xs text-content-muted">—</span> : <select value={draft.level} disabled={settingsOff} className={SELECT_CLS} aria-label={t('containers:waf.paranoiaLevel')} data-testid="waf-domain-level"
              onChange={(e) => setDraft({ ...draft, level: e.target.value as WafLevel })}>
              {LEVELS.map((l) => <option key={l} value={l}>{t(`containers:form.${LEVEL_KEY[l]}`)}</option>)}
            </select>}
          </span>
        </>) : (<>
          <SegmentedControl testId="waf-domain-mode" label={t('containers:waf.mode')} disabled={settingsOff} value={draft.mode} onChange={(mode) => setDraft({ ...draft, mode })}
            options={[{ value: 'DETECT', label: t('waf:overview.modeDetect'), title: t('containers:form.wafModeDetect') }, { value: 'BLOCK', label: t('waf:overview.modeBlock'), title: t('containers:form.wafModeBlock') }]} />
          <SegmentedControl testId="waf-domain-level" label={t('containers:waf.paranoiaLevel')} disabled={settingsOff} value={draft.level} onChange={(level) => setDraft({ ...draft, level })}
            options={LEVELS.map((l) => ({ value: l, label: l, title: t(`containers:form.${LEVEL_KEY[l]}`) }))} />
        </>)}
        {dirty && (<>
          <button type="button" disabled={save.isPending} onClick={() => save.mutate(patch)} data-testid="waf-domain-save"
            className="px-3 py-1 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs disabled:opacity-50">
            {save.isPending ? t('common:saving') : t('common:save')}
          </button>
          <button type="button" disabled={save.isPending} onClick={() => setDraft(base)} data-testid="waf-domain-cancel" className="px-2 py-1 text-xs text-content-secondary hover:text-content-primary">
            {t('common:cancel')}
          </button>
        </>)}
      </div>
      {terminates && !base.on && <p className="text-xs text-warning" data-testid="waf-domain-terminates">{t('domains:waf.terminates')}</p>}
    </div>
  );
}
