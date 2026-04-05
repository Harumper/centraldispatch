import { useTranslation } from 'react-i18next';
import type { Domain } from '../../types/models';
import type { WizardFormData } from '../ServiceWizard';

interface StepDomainRouteProps {
  formData: WizardFormData;
  setFormData: (data: WizardFormData) => void;
  domains: Domain[] | undefined;
  getPreviewUrl: () => string;
  getServiceUrl: () => string;
}

export default function StepDomainRoute({ formData, setFormData, domains, getPreviewUrl, getServiceUrl }: StepDomainRouteProps) {
  const { t } = useTranslation(['services', 'common']);

  return (
    <div className="space-y-4">
      <div className="p-4 bg-surface-tertiary rounded-lg border border-border">
        <p className="text-sm text-content-secondary mb-3">
          {t('services:wizardDomain.associateDescription')}
          <span className="text-content-muted"> {t('services:wizardDomain.optionalNote')}</span>
        </p>

        {/* Domain Selection */}
        <div className="space-y-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              checked={!formData.createNewDomain}
              onChange={() => setFormData({ ...formData, createNewDomain: false })}
              className="text-primary-500 focus:ring-primary-500"
            />
            <span className="text-content-primary">{t('services:wizardDomain.useExistingDomain')}</span>
          </label>

          {!formData.createNewDomain && (
            <select
              value={formData.domainId}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, domainId: e.target.value })}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
            >
              <option value="">{t('services:wizardDomain.noDomainOption')}</option>
              {domains?.map((domain) => (
                <option key={domain.id} value={domain.id}>
                  {domain.name} ({domain.provider})
                </option>
              ))}
            </select>
          )}

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              checked={formData.createNewDomain}
              onChange={() => setFormData({ ...formData, createNewDomain: true, domainId: '' })}
              className="text-primary-500 focus:ring-primary-500"
            />
            <span className="text-content-primary">{t('services:wizardDomain.createNewDomain')}</span>
          </label>

          {formData.createNewDomain && (
            <div className="space-y-3 pl-6">
              <input
                type="text"
                value={formData.newDomainName}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, newDomainName: e.target.value })}
                placeholder="example.com"
                className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
              />
              <select
                value={formData.newDomainProvider}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, newDomainProvider: e.target.value as WizardFormData['newDomainProvider'] })}
                className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
              >
                <option value="MANUAL">Manual</option>
                <option value="OVH">OVH</option>
                <option value="CLOUDFLARE">Cloudflare</option>
                <option value="LOCAL">Local (.local, .test)</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Route Configuration - only show if domain selected */}
      {(formData.domainId || formData.createNewDomain) && (
        <div className="space-y-4">
          <h3 className="text-content-primary font-medium">{t('services:wizardDomain.routeConfiguration')}</h3>

          {/* Route Type */}
          <div>
            <label className="block text-sm text-content-secondary mb-2">{t('services:wizardDomain.routeType')}</label>
            <div className="flex gap-2">
              {(['HTTP', 'TCP', 'UDP'] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setFormData({ ...formData, routeType: type })}
                  className={`flex-1 px-4 py-2 rounded-lg border transition-colors ${
                    formData.routeType === type
                      ? 'bg-primary-600 border-primary-500 text-content-primary'
                      : 'bg-surface-tertiary border-border-secondary text-content-secondary hover:border-content-muted'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          {/* Subdomain */}
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('services:wizardDomain.subdomain')}</label>
            <input
              type="text"
              value={formData.subdomain}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, subdomain: e.target.value })}
              placeholder="@ for root, or api, www, etc."
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
            />
            <p className="text-xs text-content-muted mt-1">
              {t('services:wizardDomain.subdomainHint')}
            </p>
          </div>

          {/* Path Prefix (HTTP only) */}
          {formData.routeType === 'HTTP' && (
            <div>
              <label className="block text-sm text-content-secondary mb-1">{t('services:wizardDomain.pathPrefixOptional')}</label>
              <input
                type="text"
                value={formData.pathPrefix}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, pathPrefix: e.target.value })}
                placeholder="/api, /v1, etc."
                className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
              />
            </div>
          )}

          {/* Preview */}
          <div className="p-4 bg-surface-primary rounded-lg">
            <p className="text-xs text-content-muted mb-2">{t('services:wizardDomain.preview')}</p>
            <div className="flex items-center gap-2">
              <span className="text-cyan-400 font-mono">
                {getPreviewUrl()}
              </span>
              <span className="text-content-muted">→</span>
              <span className="text-orange-400 font-mono text-sm">
                {getServiceUrl()}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
