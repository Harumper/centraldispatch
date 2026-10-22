// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { InstanceFormData } from './instanceFormTypes';

/** Docker provider toggles of the instance form (unchanged, extracted from InstanceFormFields). */
export default function DockerProviderFields({ formData, setFormData }: { formData: InstanceFormData; setFormData: (d: InstanceFormData) => void }) {
  const { t } = useTranslation('containers');
  return (
    <div className="border-t border-border pt-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h4 className="text-sm font-medium text-content-secondary">{t('form.dockerProvider')}</h4>
          <p className="text-xs text-content-muted">{t('form.dockerProviderHelp')}</p>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input type="checkbox" checked={formData.dockerEnabled} onChange={(e) => setFormData({ ...formData, dockerEnabled: e.target.checked })} className="sr-only peer" />
          <div className="w-11 h-6 bg-surface-tertiary rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[0.125rem] after:left-[0.125rem] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-600" />
        </label>
      </div>
      {formData.dockerEnabled && (
        <label className="flex items-start gap-2 cursor-pointer">
          <input type="checkbox" checked={formData.dockerExposedByDefault} onChange={(e) => setFormData({ ...formData, dockerExposedByDefault: e.target.checked })} className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-primary-500" />
          <div>
            <span className="text-sm text-content-secondary">{t('form.exposeByDefault')}</span>
            <p className="text-xs text-content-muted">{t('form.exposeByDefaultHelp')}</p>
          </div>
        </label>
      )}
    </div>
  );
}
