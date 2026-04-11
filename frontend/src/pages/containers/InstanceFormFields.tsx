import { useTranslation } from 'react-i18next';
import type { TraefikInstance, TraefikRole, WafMode, WafLevel } from '../../types/models';
import type { InstanceFormData } from './instanceFormTypes';

interface InstanceFormFieldsProps {
  formData: InstanceFormData;
  setFormData: (data: InstanceFormData) => void;
  masterInstances: TraefikInstance[];
}

const INPUT_CLASS =
  'w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500';

export default function InstanceFormFields({ formData, setFormData, masterInstances }: InstanceFormFieldsProps) {
  const { t } = useTranslation('containers');

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm text-content-secondary mb-1">{t('form.name')} *</label>
        <input
          type="text"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          className={INPUT_CLASS}
          required
          autoFocus
        />
      </div>

      <div>
        <label className="block text-sm text-content-secondary mb-1">{t('form.description')}</label>
        <input
          type="text"
          value={formData.description}
          onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <label className="block text-sm text-content-secondary mb-1">{t('form.role')}</label>
        <select
          value={formData.role}
          onChange={(e) => setFormData({ ...formData, role: e.target.value as TraefikRole })}
          className={INPUT_CLASS}
        >
          <option value="MASTER">{t('form.roleMaster')}</option>
          <option value="DISPATCHER">{t('form.roleDispatcher')}</option>
        </select>
        <p className="text-xs text-content-muted mt-1">
          {t('form.roleHelp')}
        </p>
      </div>

      {formData.role === 'DISPATCHER' && masterInstances.length > 0 && (
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('form.parentInstance')}</label>
          <select
            value={formData.parentId}
            onChange={(e) => setFormData({ ...formData, parentId: e.target.value })}
            className={INPUT_CLASS}
          >
            <option value="">{t('form.parentNone')}</option>
            {masterInstances.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </div>
      )}

      {formData.role === 'MASTER' && (
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('form.httpPort')}</label>
            <input
              type="number"
              value={formData.httpPort}
              onChange={(e) => setFormData({ ...formData, httpPort: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('form.httpsPort')}</label>
            <input
              type="number"
              value={formData.httpsPort}
              onChange={(e) => setFormData({ ...formData, httpsPort: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('form.dashboardPort')}</label>
            <input
              type="number"
              value={formData.dashboardPort}
              onChange={(e) => setFormData({ ...formData, dashboardPort: e.target.value })}
              placeholder={t('form.dashboardOptional')}
              className={INPUT_CLASS}
            />
          </div>
        </div>
      )}

      {/* Docker Provider */}
      <div className="border-t border-border pt-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h4 className="text-sm font-medium text-content-secondary">{t('form.dockerProvider')}</h4>
            <p className="text-xs text-content-muted">{t('form.dockerProviderHelp')}</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={formData.dockerEnabled}
              onChange={(e) => setFormData({ ...formData, dockerEnabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-surface-tertiary rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary-600" />
          </label>
        </div>
        {formData.dockerEnabled && (
          <div className="space-y-3">
            <input
              type="text"
              value={formData.dockerNetwork}
              onChange={(e) => setFormData({ ...formData, dockerNetwork: e.target.value })}
              placeholder={t('form.dockerNetworkPlaceholder')}
              className={INPUT_CLASS}
            />
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.dockerExposedByDefault}
                onChange={(e) => setFormData({ ...formData, dockerExposedByDefault: e.target.checked })}
                className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-primary-500"
              />
              <div>
                <span className="text-sm text-content-secondary">{t('form.exposeByDefault')}</span>
                <p className="text-xs text-content-muted">{t('form.exposeByDefaultHelp')}</p>
              </div>
            </label>
          </div>
        )}
      </div>

      {/* WAF (Dispatcher only) */}
      {formData.role === 'DISPATCHER' && (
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
        </div>
      )}
    </div>
  );
}
