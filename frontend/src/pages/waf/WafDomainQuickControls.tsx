// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The quick WAF controls of ONE domain in the Dispatcher's Domains tab — on/off, mode (Detection · Blocking), level
 * (LOW · MEDIUM · HIGH · PARANOID) as segmented buttons. The draft (choose, then ONE Save = one PUT = one hot reload)
 * and the guards come from useWafDomainDraft, shared with the WAF overview's column cells (WafDomainCells).
 */
import { useTranslation } from 'react-i18next';
import SegmentedControl from '../../components/SegmentedControl';
import { useWafDomainDraft, LEVELS, LEVEL_KEY } from '../../hooks/useWafDomainDraft';
import type { Domain } from '../../types';

interface Props { domain: Domain; instanceId: string; eligible: boolean; onDirtyChange?: (dirty: boolean) => void }

export default function WafDomainQuickControls({ domain, instanceId, eligible, onDirtyChange }: Props) {
  const { t } = useTranslation(['waf', 'domains', 'containers', 'common']);
  const d = useWafDomainDraft(domain, instanceId, eligible, onDirtyChange);

  return (
    <div className="space-y-1" data-testid="waf-quick" data-dirty={d.dirty || undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs text-content-secondary">
          <input type="checkbox" checked={d.draft.on} disabled={d.lockedOff || d.pending} data-testid="waf-domain-toggle"
            aria-label={t('waf:domains.toggle', { name: domain.name })} onChange={(e) => d.set({ on: e.target.checked })} className="rounded border-border-secondary" />
          {d.draft.on ? t('waf:quick.on') : t('waf:domains.off')}
        </label>
        <SegmentedControl testId="waf-domain-mode" label={t('containers:waf.mode')} disabled={d.settingsOff} value={d.draft.mode} onChange={(mode) => d.set({ mode })}
          options={[{ value: 'DETECT', label: t('waf:overview.modeDetect'), title: t('containers:form.wafModeDetect') }, { value: 'BLOCK', label: t('waf:overview.modeBlock'), title: t('containers:form.wafModeBlock') }]} />
        <SegmentedControl testId="waf-domain-level" label={t('containers:waf.paranoiaLevel')} disabled={d.settingsOff} value={d.draft.level} onChange={(level) => d.set({ level })}
          options={LEVELS.map((l) => ({ value: l, label: l, title: t(`containers:form.${LEVEL_KEY[l]}`) }))} />
        {d.dirty && (<>
          <button type="button" disabled={d.pending} onClick={d.apply} data-testid="waf-domain-save"
            className="px-3 py-1 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs disabled:opacity-50">
            {d.pending ? t('common:saving') : t('common:save')}
          </button>
          <button type="button" disabled={d.pending} onClick={d.reset} data-testid="waf-domain-cancel" className="px-2 py-1 text-xs text-content-secondary hover:text-content-primary">
            {t('common:cancel')}
          </button>
        </>)}
      </div>
      {d.showTerminates && <p className="text-xs text-warning" data-testid="waf-domain-terminates">{t('domains:waf.terminates')}</p>}
    </div>
  );
}
