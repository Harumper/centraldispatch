import { useTranslation } from 'react-i18next';
import type { WafMode, WafLevel } from '../../types/models';
import type { InstanceFormData } from './instanceFormTypes';

interface WafFormFieldsProps {
  formData: InstanceFormData;
  setFormData: (data: InstanceFormData) => void;
  /** Edit context: warn that saving redeploys a live WAF (C1 / D1). */
  showRedeployHint?: boolean;
}

/**
 * WAF toggle + mode/level selects for a DISPATCHER instance form.
 * Shared between creation (InstanceFormFields) and edition (ConfigSection).
 * The caller is responsible for gating on formData.role === 'DISPATCHER'.
 */
export default function WafFormFields({ formData, setFormData, showRedeployHint }: WafFormFieldsProps) {
  const { t } = useTranslation('containers');

  return (
    <div className="border-t border-border pt-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h4 className="text-sm font-medium text-content-secondary">{t('form.wafProtection')}</h4>
          <p className="text-xs text-content-muted">{t('form.wafProtectionHelp')}</p>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={formData.wafEnabled}
            onChange={(e) => setFormData({ ...formData, wafEnabled: e.target.checked })}
            className="sr-only peer"
          />
          <div className="w-11 h-6 bg-surface-tertiary rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600" />
        </label>
      </div>
      {formData.wafEnabled && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-content-muted mb-1">{t('form.wafMode')}</label>
            <select
              value={formData.wafMode}
              onChange={(e) => setFormData({ ...formData, wafMode: e.target.value as WafMode })}
              className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm"
            >
              <option value="BLOCK">{t('form.wafModeBlock')}</option>
              <option value="DETECT">{t('form.wafModeDetect')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-content-muted mb-1">{t('form.wafLevel')}</label>
            <select
              value={formData.wafLevel}
              onChange={(e) => setFormData({ ...formData, wafLevel: e.target.value as WafLevel })}
              className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm"
            >
              <option value="LOW">{t('form.wafLevelLow')}</option>
              <option value="MEDIUM">{t('form.wafLevelMedium')}</option>
              <option value="HIGH">{t('form.wafLevelHigh')}</option>
              <option value="PARANOID">{t('form.wafLevelParanoid')}</option>
            </select>
          </div>
        </div>
      )}
      {showRedeployHint && (
        <p className="text-xs text-content-muted mt-2">ⓘ {t('form.wafEditHint')}</p>
      )}
    </div>
  );
}
