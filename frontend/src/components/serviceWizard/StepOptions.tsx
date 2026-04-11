import { useTranslation } from 'react-i18next';
import type { WizardFormData } from './wizardTypes';
import type { WafMode, WafLevel } from '../../types/models';

interface StepOptionsProps {
  formData: WizardFormData;
  setFormData: (data: WizardFormData) => void;
  getPreviewUrl: () => string;
  getServiceUrl: () => string;
}

export default function StepOptions({ formData, setFormData, getPreviewUrl, getServiceUrl }: StepOptionsProps) {
  const { t } = useTranslation(['services', 'common']);
  const hasDomain = !!formData.domainId;

  return (
    <div className="space-y-4">
      {/* TLS & Security */}
      {hasDomain && (
        <div className="p-4 bg-surface-tertiary rounded-lg border border-border space-y-4">
          <h3 className="text-content-primary font-medium">{t('services:wizardOptions.security')}</h3>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.tlsEnabled}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, tlsEnabled: e.target.checked })}
              className="rounded bg-surface-tertiary border-border-secondary text-green-500 focus:ring-green-500"
            />
            <div>
              <span className="text-content-primary">{t('services:wizardOptions.enableTls')}</span>
              <p className="text-xs text-content-muted">{t('services:wizardOptions.tlsDescription')}</p>
            </div>
          </label>

          {formData.routeType === 'HTTP' && (
            <>
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.wafEnabled}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, wafEnabled: e.target.checked })}
                  className="rounded bg-surface-tertiary border-border-secondary text-amber-500 focus:ring-amber-500"
                />
                <div>
                  <span className="text-content-primary">{t('services:wizardOptions.enableWaf')}</span>
                  <p className="text-xs text-content-muted">{t('services:wizardOptions.wafDescription')}</p>
                </div>
              </label>

              {formData.wafEnabled && (
                <div className="grid grid-cols-2 gap-3 pl-8">
                  <div>
                    <label className="block text-xs text-content-muted mb-1">{t('services:wizardOptions.mode')}</label>
                    <select
                      value={formData.wafMode}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, wafMode: e.target.value as WafMode })}
                      className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded text-sm text-content-primary"
                    >
                      <option value="BLOCK">{t('services:wizardOptions.block')}</option>
                      <option value="DETECT">{t('services:wizardOptions.detectOnly')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-content-muted mb-1">{t('services:wizardOptions.level')}</label>
                    <select
                      value={formData.wafLevel}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, wafLevel: e.target.value as WafLevel })}
                      className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded text-sm text-content-primary"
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
        <div className="p-4 bg-surface-tertiary rounded-lg border border-border space-y-3">
          <h3 className="text-content-primary font-medium">{t('services:wizardOptions.routeOptions')}</h3>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.websocket}
                onChange={(e) => setFormData({ ...formData, websocket: e.target.checked })}
                className="rounded bg-surface-tertiary border-border-secondary text-primary-500"
              />
              <span className="text-sm text-content-secondary">{t('services:routes.websocket')}</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.stripPrefix}
                onChange={(e) => setFormData({ ...formData, stripPrefix: e.target.checked })}
                className="rounded bg-surface-tertiary border-border-secondary text-primary-500"
              />
              <span className="text-sm text-content-secondary">{t('services:routes.stripPrefix')}</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer col-span-2">
              <input
                type="checkbox"
                checked={formData.passHostHeader}
                onChange={(e) => setFormData({ ...formData, passHostHeader: e.target.checked })}
                className="rounded bg-surface-tertiary border-border-secondary text-primary-500"
              />
              <div>
                <span className="text-sm text-content-secondary">{t('services:routes.passHostHeader', 'Pass host header')}</span>
                <p className="text-xs text-content-muted">{t('services:routes.passHostHeaderHelp', 'Forward the original Host header to the backend (usually on).')}</p>
              </div>
            </label>
          </div>
        </div>
      )}

      {/* Monitoring */}
      <div className="p-4 bg-surface-tertiary rounded-lg border border-border space-y-4">
        <div>
          <h3 className="text-content-primary font-medium">{t('services:monitoring.title')}</h3>
          <p className="text-xs text-content-muted mt-1">
            {t('services:monitoring.description')}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('services:monitoring.checkMethod')}</label>
            <select
              value={formData.healthCheckMethod}
              onChange={(e) => setFormData({ ...formData, healthCheckMethod: e.target.value })}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary"
            >
              <option value="TCP">{t('services:monitoring.methodTcp')}</option>
              <option value="HEAD">{t('services:monitoring.methodHead')}</option>
              <option value="GET">{t('services:monitoring.methodGet')}</option>
              <option value="ICMP">{t('services:monitoring.methodIcmp')}</option>
              <option value="NONE">{t('services:monitoring.methodNone')}</option>
            </select>
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('services:monitoring.interval')}</label>
            <input
              type="number" min={10}
              value={formData.healthCheckInterval}
              onChange={(e) => setFormData({ ...formData, healthCheckInterval: parseInt(e.target.value) || 60 })}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary"
            />
          </div>
        </div>

        {(formData.healthCheckMethod === 'HEAD' || formData.healthCheckMethod === 'GET') && (
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('services:monitoring.endpoint')}</label>
            <input
              type="text"
              value={formData.healthEndpoint}
              onChange={(e) => setFormData({ ...formData, healthEndpoint: e.target.value })}
              placeholder={t('services:monitoring.endpointPlaceholder')}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary"
            />
            <p className="text-xs text-content-muted mt-1">{t('services:monitoring.endpointHelp')}</p>
          </div>
        )}
      </div>

      {/* Service Metadata */}
      <div className="p-4 bg-surface-tertiary rounded-lg border border-border space-y-4">
        <h3 className="text-content-primary font-medium">{t('services:wizardOptions.metadata')}</h3>

        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('services:general.environment')}</label>
          <select
            value={formData.environment}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, environment: e.target.value })}
            className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary"
          >
            <option value="">{t('common:notSpecified')}</option>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="development">Development</option>
            <option value="testing">Testing</option>
          </select>
        </div>

        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('services:general.tags')} ({t('services:wizardOptions.tagsPlaceholder')})</label>
          <input
            type="text"
            value={formData.tags}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, tags: e.target.value })}
            placeholder={t('services:wizardOptions.tagsPlaceholder')}
            className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary"
          />
        </div>

      </div>

      {/* Final Preview */}
      <div className="p-4 bg-primary-900/30 rounded-lg border border-primary-500/30">
        <h3 className="text-primary-400 font-medium mb-3">{t('services:wizardOptions.summary')}</h3>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-content-secondary">{t('services:wizardOptions.service')}:</span>
            <span className="text-content-primary">{formData.name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-content-secondary">{t('services:wizardOptions.backend')}:</span>
            <span className="text-content-primary font-mono text-xs">{getServiceUrl()}</span>
          </div>
          {hasDomain && (
            <>
              <div className="flex justify-between">
                <span className="text-content-secondary">{t('services:wizardOptions.publicUrl')}:</span>
                <span className="text-cyan-400 font-mono text-xs">{getPreviewUrl()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-content-secondary">{t('services:routes.tls')}:</span>
                <span className={formData.tlsEnabled ? 'text-green-400' : 'text-content-muted'}>
                  {formData.tlsEnabled ? t('common:enabled') : t('common:disabled')}
                </span>
              </div>
              {formData.wafEnabled && (
                <div className="flex justify-between">
                  <span className="text-content-secondary">{t('services:routes.waf')}:</span>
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
