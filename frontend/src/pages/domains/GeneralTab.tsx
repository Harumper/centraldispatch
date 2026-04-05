import { FormEvent } from 'react';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type {
  Domain,
  TraefikInstance,
  OvhCredential,
  CertificateType,
  DomainProvider,
  WwwRedirect,
} from '../../types/models';
import WildcardSansSection from './WildcardSansSection';

export interface DomainFormData {
  name: string;
  description: string;
  provider: DomainProvider;
  traefikId: string;
  autoSync: boolean;
  certificateType: CertificateType;
  ovhCredentialId: string;
  wildcardSans: string[];
  wwwRedirect: WwwRedirect;
}

export const DOMAIN_FORM_INITIAL: DomainFormData = {
  name: '',
  description: '',
  provider: 'MANUAL',
  traefikId: '',
  autoSync: false,
  certificateType: 'LETSENCRYPT',
  ovhCredentialId: '',
  wildcardSans: [],
  wwwRedirect: 'NONE',
};

const CERTIFICATE_TYPES: { value: CertificateType; label: string; description: string }[] = [
  { value: 'LETSENCRYPT', label: "Let's Encrypt", description: 'Automatic certificate (public domains)' },
  { value: 'MKCERT', label: 'mkcert (Local)', description: 'Local certificate for dev (.local, .test)' },
  { value: 'MANUAL', label: 'Manual', description: 'Manually provided certificate' },
  { value: 'NONE', label: 'None', description: 'No TLS certificate' },
];

interface WildcardAnalysis {
  missingWildcards?: { wildcard: string; subdomains: string[] }[];
  routesAnalyzed: number;
}

const inputClass = 'w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';
const sectionTitle = 'text-sm font-semibold text-gray-300 uppercase tracking-wider';

interface GeneralTabProps {
  formData: DomainFormData;
  setFormData: React.Dispatch<React.SetStateAction<DomainFormData>>;
  editingDomain: Domain | null;
  instances: TraefikInstance[] | undefined;
  ovhCredentials: OvhCredential[] | undefined;
  wildcardAnalysis: WildcardAnalysis | null;
  isAnalyzingWildcards: boolean;
  onSyncWildcards: (domainId: string) => void;
  isSyncingWildcards: boolean;
  onSubmit: (e: FormEvent) => void;
  onCancel: () => void;
  onDelete?: () => void;
  hasRoutes?: boolean;
}

export default function GeneralTab({
  formData,
  setFormData,
  editingDomain,
  instances,
  ovhCredentials,
  wildcardAnalysis,
  isAnalyzingWildcards,
  onSyncWildcards,
  isSyncingWildcards,
  onSubmit,
  onCancel,
  onDelete,
  hasRoutes,
}: GeneralTabProps) {
  const showOvhCredential = ovhCredentials && ovhCredentials.length > 0;

  return (
    <form onSubmit={onSubmit} className="space-y-8">
      {/* Section 1: Identity */}
      <section className="border-b border-gray-700 pb-6">
        <h4 className={sectionTitle}>Identity</h4>
        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-sm text-gray-400 mb-1">Domain Name</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="example.com"
              className={inputClass}
              required
              disabled={!!editingDomain}
            />
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-1">Description</label>
            <input
              type="text"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Optional description"
              className={inputClass}
            />
          </div>
        </div>
      </section>

      {/* Section 2: Infrastructure */}
      <section className="border-b border-gray-700 pb-6">
        <h4 className={sectionTitle}>Infrastructure</h4>
        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-sm text-gray-400 mb-1">Traefik Instance</label>
            <select
              value={formData.traefikId}
              onChange={(e) => setFormData({ ...formData, traefikId: e.target.value })}
              className={inputClass}
            >
              <option value="">Not assigned</option>
              {instances?.map((instance) => (
                <option key={instance.id} value={instance.id}>
                  {instance.name} ({instance.role})
                </option>
              ))}
            </select>
          </div>
          <div className={showOvhCredential ? 'grid grid-cols-2 gap-4' : ''}>
            <div>
              <label className="block text-sm text-gray-400 mb-1">Provider DNS</label>
              <select
                value={formData.provider}
                onChange={(e) => setFormData({ ...formData, provider: e.target.value as DomainProvider })}
                className={inputClass}
              >
                <option value="MANUAL">Manual</option>
                <option value="OVH">OVH</option>
                <option value="CLOUDFLARE">Cloudflare</option>
                <option value="LOCAL">Local</option>
              </select>
            </div>
            {showOvhCredential && (
              <div>
                <label className="block text-sm text-gray-400 mb-1">OVH Credential</label>
                <select
                  value={formData.ovhCredentialId}
                  onChange={(e) => setFormData({ ...formData, ovhCredentialId: e.target.value })}
                  className={inputClass}
                >
                  <option value="">Select credential</option>
                  {ovhCredentials.map((cred) => (
                    <option key={cred.id} value={cred.id}>{cred.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 3: SSL Certificate */}
      <section className="border-b border-gray-700 pb-6">
        <h4 className={sectionTitle}>SSL Certificate</h4>
        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-sm text-gray-400 mb-1">Certificate Type</label>
            <select
              value={formData.certificateType}
              onChange={(e) => setFormData({ ...formData, certificateType: e.target.value as CertificateType })}
              className={inputClass}
            >
              {CERTIFICATE_TYPES.map((type) => (
                <option key={type.value} value={type.value}>{type.label}</option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">
              {CERTIFICATE_TYPES.find((t) => t.value === formData.certificateType)?.description}
            </p>
          </div>
          {formData.certificateType === 'LETSENCRYPT' && (
            <WildcardSansSection
              formData={formData}
              setFormData={setFormData}
              editingDomain={editingDomain}
              wildcardAnalysis={wildcardAnalysis}
              isAnalyzingWildcards={isAnalyzingWildcards}
              onSyncWildcards={onSyncWildcards}
              isSyncingWildcards={isSyncingWildcards}
            />
          )}
        </div>
      </section>

      {/* Section 4: Options */}
      <section className="border-b border-gray-700 pb-6">
        <h4 className={sectionTitle}>Options</h4>
        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-sm text-gray-400 mb-1">WWW Redirect</label>
            <select
              value={formData.wwwRedirect}
              onChange={(e) => setFormData({ ...formData, wwwRedirect: e.target.value as WwwRedirect })}
              className={inputClass}
            >
              <option value="NONE">None</option>
              <option value="APEX_TO_WWW">
                {formData.name || 'domain.com'} &rarr; www.{formData.name || 'domain.com'}
              </option>
              <option value="WWW_TO_APEX">
                www.{formData.name || 'domain.com'} &rarr; {formData.name || 'domain.com'}
              </option>
            </select>
            <p className="text-xs text-gray-500 mt-1">
              Permanent 301 redirect between apex domain and www subdomain
            </p>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.autoSync}
              onChange={(e) => setFormData({ ...formData, autoSync: e.target.checked })}
              className="rounded border-gray-600 bg-gray-700 text-primary-500 focus:ring-primary-500/50"
            />
            <span className="text-sm text-gray-300">Auto-sync DNS</span>
            <span className="text-xs text-gray-500">Automatically synchronize DNS records when routes change</span>
          </label>
        </div>
      </section>

      {/* Section 5: Danger Zone (editing only) */}
      {editingDomain && onDelete && (
        <section className="border-t border-red-500/30 pt-6">
          <div className="flex items-center gap-2 mb-4">
            <ExclamationTriangleIcon className="h-5 w-5 text-red-400" />
            <h4 className="text-sm font-semibold text-red-400 uppercase tracking-wider">Danger Zone</h4>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-red-500/20 bg-red-500/5 p-4">
            <div>
              <p className="text-sm font-medium text-white">Delete this domain</p>
              <p className="text-xs text-gray-400 mt-0.5">
                {hasRoutes
                  ? 'This domain has active routes. Remove all routes before deleting.'
                  : 'Permanently delete this domain, its DNS records, and certificates.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onDelete}
              disabled={hasRoutes}
              className="px-4 py-2 bg-red-600 rounded-lg hover:bg-red-700 transition-colors text-white text-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Delete Domain
            </button>
          </div>
        </section>
      )}

      {/* Action Buttons */}
      <div className="flex justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
        >
          {editingDomain ? 'Update' : 'Save'}
        </button>
      </div>
    </form>
  );
}
