// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import type { InstanceFormData } from './instanceFormTypes';

interface WafFormFieldsProps {
  formData: InstanceFormData;
  setFormData: (data: InstanceFormData) => void;
  /** Edit context (existing instance): mode/level are read-only here, edited on /waf/:id. */
  instanceId?: string;
}

const LEVEL_KEY: Record<string, string> = { LOW: 'wafLevelLow', MEDIUM: 'wafLevelMedium', HIGH: 'wafLevelHigh', PARANOID: 'wafLevelParanoid' };

/**
 * WAF enable toggle of a DISPATCHER instance form. Mode / paranoia level have a
 * SINGLE edit surface, the WAF page (W2): at creation the instance starts on the
 * defaults (Block / PL2, from INITIAL_FORM_DATA); in edition they are shown
 * read-only with a link to the page. The caller gates on role === 'DISPATCHER'.
 */
export default function WafFormFields({ formData, setFormData, instanceId }: WafFormFieldsProps) {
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
      {formData.wafEnabled && (instanceId ? (
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="text-content-muted">
            {t('form.wafMode')}: <span className="text-content-primary">{formData.wafMode === 'BLOCK' ? t('form.wafModeBlock') : t('form.wafModeDetect')}</span>
            {' · '}
            {t('form.wafLevel')}: <span className="text-content-primary">{t(`form.${LEVEL_KEY[formData.wafLevel] || 'wafLevelMedium'}`)}</span>
          </span>
          <Link to={`/waf/${instanceId}`} className="inline-flex items-center gap-1 text-primary-400 hover:text-primary-300 whitespace-nowrap">
            {t('form.wafEditOnPage')} <ArrowTopRightOnSquareIcon className="h-3 w-3" />
          </Link>
        </div>
      ) : (
        <p className="text-xs text-content-muted">{t('form.wafCreateDefaults')}</p>
      ))}
      {instanceId && (
        <p className="text-xs text-content-muted mt-2">ⓘ {t('form.wafEditHint')}</p>
      )}
    </div>
  );
}
