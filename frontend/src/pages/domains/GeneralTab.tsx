import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Domain, TraefikInstance, WwwRedirect } from '../../types/models';

export type DomainProvider = 'MANUAL' | 'OVH' | 'CLOUDFLARE' | 'LOCAL';
export type CertificateType = 'LETSENCRYPT' | 'MANUAL' | 'NONE';

export interface DomainFormData {
  name: string;
  description: string;
  provider: DomainProvider;
  traefikId: string;
  certificateType: CertificateType;
  wildcardSans: string[];
  wwwRedirect: WwwRedirect;
  forceHttps: boolean;
  disableLanOnly: boolean;
}

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';
const sectionTitle = 'text-sm font-semibold text-content-secondary uppercase tracking-wider';

interface GeneralTabProps {
  formData: DomainFormData;
  setFormData: React.Dispatch<React.SetStateAction<DomainFormData>>;
  editingDomain: Domain | null;
  instances: TraefikInstance[] | undefined;
  onSubmit: (e: FormEvent) => void;
  onCancel: () => void;
}

export default function GeneralTab({ formData, setFormData, editingDomain, instances, onSubmit, onCancel }: GeneralTabProps) {
  const { t } = useTranslation(['domains', 'common']);

  return (
    <form onSubmit={onSubmit} className="space-y-8">
      {/* Identity */}
      <section className="border-b border-border pb-6">
        <h4 className={sectionTitle}>{t('domains:general.identity')}</h4>
        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-sm text-content-secondary mb-1">Domain Name</label>
            <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })}
              placeholder="example.com" className={inputClass} required />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('domains:general.description')}</label>
            <input type="text" value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })}
              placeholder="Optional description" className={inputClass} />
          </div>
        </div>
      </section>

      {/* Infrastructure */}
      <section className="border-b border-border pb-6">
        <h4 className={sectionTitle}>{t('domains:general.infrastructure')}</h4>
        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('domains:general.provider', 'DNS Provider')}</label>
            <select value={formData.provider} onChange={e => setFormData({ ...formData, provider: e.target.value as DomainProvider })} className={inputClass}>
              <option value="OVH">OVH</option>
              <option value="MANUAL">Manual</option>
              {/* LOCAL is set by the backend for local suffixes, never chosen by hand (S6) */}
              {formData.provider === 'LOCAL' && <option value="LOCAL" disabled>Local (auto)</option>}
            </select>
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('domains:general.traefikInstance')}</label>
            <select value={formData.traefikId} onChange={e => setFormData({ ...formData, traefikId: e.target.value })} className={inputClass}>
              <option value="">Not assigned</option>
              {instances?.map(i => <option key={i.id} value={i.id}>{i.name} ({i.role})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('domains:general.wwwRedirect')}</label>
            <select value={formData.wwwRedirect} onChange={e => setFormData({ ...formData, wwwRedirect: e.target.value as WwwRedirect })} className={inputClass}>
              <option value="NONE">None</option>
              <option value="APEX_TO_WWW">{formData.name || 'domain.com'} → www.{formData.name || 'domain.com'}</option>
              <option value="WWW_TO_APEX">www.{formData.name || 'domain.com'} → {formData.name || 'domain.com'}</option>
            </select>
            <p className="text-xs text-content-muted mt-1">Permanent 301 redirect between apex domain and www subdomain</p>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={formData.forceHttps}
              onChange={e => setFormData({ ...formData, forceHttps: e.target.checked })}
              className="rounded bg-surface-tertiary border-border-secondary text-primary-500 focus:ring-primary-500" />
            <span className="text-sm text-content-secondary">Force HTTPS (redirect HTTP → HTTPS)</span>
          </label>
          {editingDomain?.localZone && (
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={formData.disableLanOnly}
                onChange={e => setFormData({ ...formData, disableLanOnly: e.target.checked })}
                className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-primary-500 focus:ring-primary-500" />
              <span className="text-sm text-content-secondary">
                {t('domains:general.disableLanOnly')}
                <span className="block text-xs text-content-muted">{t('domains:general.disableLanOnlyHint')}</span>
              </span>
            </label>
          )}
        </div>
      </section>

      {/* Actions */}
      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onCancel} className="px-4 py-2 text-content-secondary hover:text-content-primary transition-colors">{t('common:cancel')}</button>
        <button type="submit" className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white">
          {editingDomain ? t('common:update') : t('common:save')}
        </button>
      </div>
    </form>
  );
}
