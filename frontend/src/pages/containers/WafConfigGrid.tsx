// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { UseMutationResult } from '@tanstack/react-query';
import type { TraefikInstance, WafMode, WafLevel } from '../../types';

type SettingsMutation = Pick<UseMutationResult<unknown, unknown, { wafMode?: string; wafLevel?: string }>, 'mutate' | 'isPending'>;

interface WafConfigGridProps {
  instance: TraefikInstance;
  /** Actual Docker network from getWafStatus (null/undefined when no container). */
  network?: string | null;
  /**
   * When given, mode and paranoia level are editable inline (W2): this is the
   * SINGLE edit surface for them — the instance form shows them read-only.
   */
  updateSettings?: SettingsMutation;
}

const SELECT_CLS = 'w-full px-2 py-1.5 bg-surface-secondary border border-border-secondary rounded-lg text-content-primary text-sm disabled:opacity-50';
const LEVELS: WafLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'PARANOID'];
const LEVEL_KEY: Record<WafLevel, string> = { LOW: 'wafLevelLow', MEDIUM: 'wafLevelMedium', HIGH: 'wafLevelHigh', PARANOID: 'wafLevelParanoid' };

/** Config grid (mode, paranoia level, network, backend) — WAF page (editable) and instance summary (read-only). */
export default function WafConfigGrid({ instance, network, updateSettings }: WafConfigGridProps) {
  const { t } = useTranslation(['containers', 'common']);
  const [mode, setMode] = useState<WafMode>(instance.wafMode);
  const [level, setLevel] = useState<WafLevel>(instance.wafLevel);
  // Follow the server value after a save / refetch.
  useEffect(() => { setMode(instance.wafMode); setLevel(instance.wafLevel); }, [instance.wafMode, instance.wafLevel]);

  const editable = !!updateSettings;
  const changed = mode !== instance.wafMode || level !== instance.wafLevel;
  const httpEntryPoint = instance.entryPoints?.find(ep => ep.routingMode === 'HTTP');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-surface-tertiary rounded-lg p-3">
          <label className="block text-xs text-content-muted mb-1" htmlFor="waf-mode">{t('containers:waf.mode')}</label>
          <select id="waf-mode" value={mode} disabled={!editable || updateSettings?.isPending} className={SELECT_CLS}
            onChange={(e) => setMode(e.target.value as WafMode)}>
            <option value="BLOCK">{t('containers:form.wafModeBlock')}</option>
            <option value="DETECT">{t('containers:form.wafModeDetect')}</option>
          </select>
          <p className="text-xs text-content-muted mt-1">
            {mode === 'BLOCK' ? t('containers:waf.blockHint') : t('containers:waf.detectHint')}
          </p>
        </div>
        <div className="bg-surface-tertiary rounded-lg p-3">
          <label className="block text-xs text-content-muted mb-1" htmlFor="waf-level">{t('containers:waf.paranoiaLevel')}</label>
          <select id="waf-level" value={level} disabled={!editable || updateSettings?.isPending} className={SELECT_CLS}
            onChange={(e) => setLevel(e.target.value as WafLevel)}>
            {LEVELS.map((l) => <option key={l} value={l}>{t(`containers:form.${LEVEL_KEY[l]}`)}</option>)}
          </select>
        </div>
        {network && (
          <div className="bg-surface-tertiary rounded-lg p-3">
            <div className="text-xs text-content-muted mb-1">{t('containers:waf.network')}</div>
            {/* C3: the ACTUAL network from docker inspect (getWafStatus). */}
            <div className="text-sm text-content-secondary font-mono">{network}</div>
            <p className="text-xs text-content-muted mt-1">{t('containers:waf.controlNetwork')}</p>
          </div>
        )}
        {httpEntryPoint && (
          <div className="bg-surface-tertiary rounded-lg p-3">
            <div className="text-xs text-content-muted mb-1">{t('containers:waf.backend')}</div>
            <div className="text-sm text-content-secondary font-mono truncate">{instance.containerName}:{httpEntryPoint.port}</div>
            <p className="text-xs text-content-muted mt-1">{t('containers:waf.proxiedToDispatcher')}</p>
          </div>
        )}
      </div>

      {editable && (
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs text-content-muted">
            {instance.wafContainerName ? `ⓘ ${t('containers:form.wafEditHint')}` : ''}
          </p>
          <button type="button" disabled={!changed || updateSettings!.isPending}
            onClick={() => updateSettings!.mutate({ wafMode: mode, wafLevel: level })}
            className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg disabled:opacity-50 text-sm">
            {updateSettings!.isPending ? t('common:saving') : t('common:save')}
          </button>
        </div>
      )}
    </div>
  );
}
