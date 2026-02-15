import { FormEvent } from 'react';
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
  { value: 'LETSENCRYPT', label: "Let's Encrypt", description: 'Certificat automatique (domaines publics)' },
  { value: 'MKCERT', label: 'mkcert (Local)', description: 'Certificat local pour dev (.local, .test)' },
  { value: 'MANUAL', label: 'Manuel', description: 'Certificat fourni manuellement' },
  { value: 'NONE', label: 'Aucun', description: 'Pas de certificat TLS' },
];

interface WildcardAnalysis {
  missingWildcards?: { wildcard: string; subdomains: string[] }[];
  routesAnalyzed: number;
}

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
}: GeneralTabProps) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label className="block text-sm text-gray-400 mb-1">Domain Name</label>
        <input
          type="text"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder="example.com"
          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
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
          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm text-gray-400 mb-1">Provider</label>
          <select
            value={formData.provider}
            onChange={(e) => setFormData({ ...formData, provider: e.target.value as DomainProvider })}
            className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
          >
            <option value="MANUAL">Manual</option>
            <option value="OVH">OVH</option>
            <option value="CLOUDFLARE">Cloudflare</option>
            <option value="LOCAL">Local</option>
          </select>
        </div>
        <div>
          <label className="block text-sm text-gray-400 mb-1">Certificate Type</label>
          <select
            value={formData.certificateType}
            onChange={(e) => setFormData({ ...formData, certificateType: e.target.value as CertificateType })}
            className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
          >
            {CERTIFICATE_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-gray-500 mt-1">
            {CERTIFICATE_TYPES.find((t) => t.value === formData.certificateType)?.description}
          </p>
        </div>
      </div>

      {/* Wildcard SANs for multi-level subdomains - only for Let's Encrypt */}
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

      {ovhCredentials && ovhCredentials.length > 0 && (
        <div>
          <label className="block text-sm text-gray-400 mb-1">
            OVH Credential
            <span className="text-gray-500 text-xs ml-2">(for DNS sync, DynHost API, etc.)</span>
          </label>
          <select
            value={formData.ovhCredentialId}
            onChange={(e) => setFormData({ ...formData, ovhCredentialId: e.target.value })}
            className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
          >
            <option value="">Select credential</option>
            {ovhCredentials.map((cred) => (
              <option key={cred.id} value={cred.id}>
                {cred.name}
              </option>
            ))}
          </select>
          <p className="text-xs text-gray-500 mt-1">
            Required for OVH API DynHost and DNS synchronization
          </p>
        </div>
      )}
      <div>
        <label className="block text-sm text-gray-400 mb-1">Traefik Instance</label>
        <select
          value={formData.traefikId}
          onChange={(e) => setFormData({ ...formData, traefikId: e.target.value })}
          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
        >
          <option value="">Not assigned</option>
          {instances?.map((instance) => (
            <option key={instance.id} value={instance.id}>
              {instance.name} ({instance.role})
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="block text-sm text-gray-400 mb-1">WWW Redirect</label>
        <select
          value={formData.wwwRedirect}
          onChange={(e) => setFormData({ ...formData, wwwRedirect: e.target.value as WwwRedirect })}
          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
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
      <div className="flex items-center">
        <label className="flex items-center">
          <input
            type="checkbox"
            checked={formData.autoSync}
            onChange={(e) => setFormData({ ...formData, autoSync: e.target.checked })}
            className="mr-2"
          />
          <span className="text-sm text-gray-400">Auto-sync DNS</span>
        </label>
      </div>
      <div className="flex justify-end gap-3 mt-6">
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
          {editingDomain ? 'Update' : 'Create'}
        </button>
      </div>
    </form>
  );
}
