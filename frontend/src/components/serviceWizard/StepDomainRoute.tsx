import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PlusIcon } from '@heroicons/react/24/outline';
import type { Domain } from '../../types/models';
import type { WizardFormData } from './wizardTypes';

const SS_PENDING_DOMAIN = 'pendingDomainId';

interface StepDomainRouteProps {
  formData: WizardFormData;
  setFormData: (data: WizardFormData) => void;
  domains: Domain[] | undefined;
  getPreviewUrl: () => string;
  getServiceUrl: () => string;
}

export default function StepDomainRoute({ formData, setFormData, domains, getPreviewUrl, getServiceUrl }: StepDomainRouteProps) {
  const { t } = useTranslation(['services', 'common', 'domains']);
  const navigate = useNavigate();
  const location = useLocation();

  // Claim a freshly-created domain coming back from /domains/new
  useEffect(() => {
    if (formData.domainId) return;
    const pending = sessionStorage.getItem(SS_PENDING_DOMAIN);
    if (pending) {
      sessionStorage.removeItem(SS_PENDING_DOMAIN);
      setFormData({ ...formData, domainId: pending });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCreateDomain = () => {
    const returnTo = location.pathname + location.search;
    navigate(`/domains/new?returnTo=${encodeURIComponent(returnTo)}`);
  };

  return (
    <div className="space-y-4">
      <div className="p-4 bg-surface-tertiary rounded-lg border border-border">
        <p className="text-sm text-content-secondary mb-3">
          {t('services:wizardDomain.associateDescription')}
          <span className="text-content-muted"> {t('services:wizardDomain.optionalNote')}</span>
        </p>

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className="block text-sm text-content-secondary mb-1">{t('domains:title', 'Domain')}</label>
            <select
              value={formData.domainId}
              onChange={(e) => setFormData({ ...formData, domainId: e.target.value })}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
            >
              <option value="">{t('services:wizardDomain.noDomainOption')}</option>
              {domains?.map((domain) => (
                <option key={domain.id} value={domain.id}>
                  {domain.name} ({domain.provider})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={openCreateDomain}
            className="flex items-center gap-1.5 px-3 py-2 bg-primary-500/10 hover:bg-primary-500/20 border border-primary-500/30 rounded-lg text-sm text-primary-300 whitespace-nowrap"
          >
            <PlusIcon className="h-4 w-4" />
            {t('domains:newPage.title', 'New domain')}
          </button>
        </div>
        <p className="text-xs text-content-muted mt-1">
          {t('services:wizardDomain.newDomainHint', 'Creating a new domain opens the full domain form, then brings you back here with it selected.')}
        </p>
      </div>

      {/* Route Configuration - only show if domain selected */}
      {formData.domainId && (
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
              onChange={(e) => setFormData({ ...formData, subdomain: e.target.value })}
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
                onChange={(e) => setFormData({ ...formData, pathPrefix: e.target.value })}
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
