import { useTranslation } from 'react-i18next';
import type { WizardFormData } from '../ServiceWizard';
import type { WafMode, WafLevel } from '../../types/models';

interface StepOptionsProps {
  formData: WizardFormData;
  setFormData: (data: WizardFormData) => void;
  getPreviewUrl: () => string;
  getServiceUrl: () => string;
}

export default function StepOptions({ formData, setFormData, getPreviewUrl, getServiceUrl }: StepOptionsProps) {
  const { t } = useTranslation(['services', 'common']);
  const hasDomain = formData.domainId || formData.createNewDomain;

  return (
    <div className="space-y-4">
      {/* TLS & Security */}
      {hasDomain && (
        <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-700 space-y-4">
          <h3 className="text-white font-medium">{t('services:wizardOptions.security')}</h3>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.tlsEnabled}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, tlsEnabled: e.target.checked })}
              className="rounded bg-gray-700 border-gray-600 text-green-500 focus:ring-green-500"
            />
            <div>
              <span className="text-white">{t('services:wizardOptions.enableTls')}</span>
              <p className="text-xs text-gray-500">{t('services:wizardOptions.tlsDescription')}</p>
            </div>
          </label>

          {formData.routeType === 'HTTP' && (
            <>
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.wafEnabled}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, wafEnabled: e.target.checked })}
                  className="rounded bg-gray-700 border-gray-600 text-amber-500 focus:ring-amber-500"
                />
                <div>
                  <span className="text-white">{t('services:wizardOptions.enableWaf')}</span>
                  <p className="text-xs text-gray-500">{t('services:wizardOptions.wafDescription')}</p>
                </div>
              </label>

              {formData.wafEnabled && (
                <div className="grid grid-cols-2 gap-3 pl-8">
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">{t('services:wizardOptions.mode')}</label>
                    <select
                      value={formData.wafMode}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, wafMode: e.target.value as WafMode })}
                      className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-sm text-white"
                    >
                      <option value="BLOCK">{t('services:wizardOptions.block')}</option>
                      <option value="DETECT">{t('services:wizardOptions.detectOnly')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">{t('services:wizardOptions.level')}</label>
                    <select
                      value={formData.wafLevel}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, wafLevel: e.target.value as WafLevel })}
                      className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-sm text-white"
                    >
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="PARANOID">Paranoid</option>
                    </select>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Route Options */}
      {hasDomain && formData.routeType === 'HTTP' && (
        <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-700 space-y-3">
          <h3 className="text-white font-medium">{t('services:wizardOptions.routeOptions')}</h3>

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.websocket}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, websocket: e.target.checked })}
                className="rounded bg-gray-700 border-gray-600 text-primary-500"
              />
              <span className="text-sm text-gray-300">{t('services:routes.websocket')}</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.stripPrefix}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, stripPrefix: e.target.checked })}
                className="rounded bg-gray-700 border-gray-600 text-primary-500"
              />
              <span className="text-sm text-gray-300">{t('services:routes.stripPrefix')}</span>
            </label>
          </div>
        </div>
      )}

      {/* Service Metadata */}
      <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-700 space-y-4">
        <h3 className="text-white font-medium">{t('services:wizardOptions.metadata')}</h3>

        <div>
          <label className="block text-sm text-gray-400 mb-1">{t('services:general.environment')}</label>
          <select
            value={formData.environment}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, environment: e.target.value })}
            className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
          >
            <option value="">{t('common:notSpecified')}</option>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="development">Development</option>
            <option value="testing">Testing</option>
          </select>
        </div>

        <div>
          <label className="block text-sm text-gray-400 mb-1">{t('services:general.tags')} ({t('services:wizardOptions.tagsPlaceholder')})</label>
          <input
            type="text"
            value={formData.tags}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, tags: e.target.value })}
            placeholder={t('services:wizardOptions.tagsPlaceholder')}
            className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
          />
        </div>

        <div>
          <label className="block text-sm text-gray-400 mb-1">{t('services:general.healthEndpoint')}</label>
          <input
            type="text"
            value={formData.healthEndpoint}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, healthEndpoint: e.target.value })}
            placeholder="/health or /api/status"
            className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white"
          />
        </div>
      </div>

      {/* Final Preview */}
      <div className="p-4 bg-primary-900/30 rounded-lg border border-primary-500/30">
        <h3 className="text-primary-400 font-medium mb-3">{t('services:wizardOptions.summary')}</h3>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-gray-400">{t('services:wizardOptions.service')}:</span>
            <span className="text-white">{formData.name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-400">{t('services:wizardOptions.backend')}:</span>
            <span className="text-white font-mono text-xs">{getServiceUrl()}</span>
          </div>
          {hasDomain && (
            <>
              <div className="flex justify-between">
                <span className="text-gray-400">{t('services:wizardOptions.publicUrl')}:</span>
                <span className="text-cyan-400 font-mono text-xs">{getPreviewUrl()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">{t('services:routes.tls')}:</span>
                <span className={formData.tlsEnabled ? 'text-green-400' : 'text-gray-500'}>
                  {formData.tlsEnabled ? t('common:enabled') : t('common:disabled')}
                </span>
              </div>
              {formData.wafEnabled && (
                <div className="flex justify-between">
                  <span className="text-gray-400">{t('services:routes.waf')}:</span>
                  <span className="text-amber-400">{formData.wafMode} / {formData.wafLevel}</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
