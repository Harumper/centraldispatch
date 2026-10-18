// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS C1 — WHICH certificate a domain serves: type (Let's Encrypt / none), ACME mode (wildcard / per host),
 * issuance (hub delegation / direct credential), wildcard SANs. The SAME selectors as the domain's Certificate tab
 * (CertModeSelector, IssuanceModeSelector, WildcardSansSection, the internal-name lock), saved through PUT
 * /domains/:id (useDomainCertConfig) — no rule of its own.
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { settingsApi } from '../../services/api';
import { useAcmeStatus } from '../../hooks/useAcmeStatus';
import { certModeWarnings, isCertModeLocked, perHostCertCount } from '../../lib/certMode';
import { isLocalDomainName } from '../domains/wizard/localDomain';
import CertModeSelector from '../domains/CertModeSelector';
import IssuanceModeSelector from '../domains/IssuanceModeSelector';
import WildcardSansSection from '../domains/WildcardSansSection';
import { useDomainCertConfig } from './useDomainCertConfig';
import type { AppSettings, CertificateType, Domain } from '../../types';

const SELECT = 'w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500';

export default function TlsCertConfig({ domain }: { domain: Domain }) {
  const { t } = useTranslation(['domains', 'certificates', 'common']);
  const c = useDomainCertConfig(domain);
  const { data: appSettings } = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then((r) => r.data), retry: false });
  const { data: acmeStatus } = useAcmeStatus();
  const locked = isCertModeLocked({ localName: isLocalDomainName(domain.name, appSettings?.dnsLocalSuffixes), localZone: domain.localZone });
  const mode = locked ? 'DNS_WILDCARD' : c.formData.certMode;
  const le = c.formData.certificateType === 'LETSENCRYPT';

  return (
    <div className="space-y-3" data-testid="tls-cert-config">
      <label className="block space-y-1">
        <span className="block text-xs text-content-secondary">{t('domains:certificate.certificateType')}</span>
        <select value={c.formData.certificateType} onChange={(e) => c.setFormData({ ...c.formData, certificateType: e.target.value as CertificateType })} className={SELECT} data-testid="tls-cert-type">
          <option value="LETSENCRYPT">Let&apos;s Encrypt</option>
          <option value="NONE">{t('common:none')}</option>
        </select>
      </label>
      {le && <CertModeSelector value={mode} locked={locked} certCount={perHostCertCount(c.routes)} idPrefix="tls-cert-mode"
        warnings={certModeWarnings({ certMode: mode, routes: c.routes, dns01Configured: acmeStatus?.dns01Configured })}
        onChange={(certMode) => c.setFormData({ ...c.formData, certMode })} />}
      {le && <IssuanceModeSelector domainName={domain.name} certMode={mode} locked={locked} value={c.formData.acmeCredentialId} idPrefix="tls-issuance"
        onChange={(acmeCredentialId) => c.setFormData({ ...c.formData, acmeCredentialId })} />}
      {le && mode === 'DNS_WILDCARD' && <WildcardSansSection formData={c.formData} setFormData={c.setFormData} editingDomain={domain}
        wildcardAnalysis={c.analysis} isAnalyzingWildcards={c.analyzing} onSyncWildcards={() => c.sync.mutate()} isSyncingWildcards={c.sync.isPending} />}
      {c.dirty && (
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => c.setFormData({ ...c.formData, certificateType: domain.certificateType, certMode: domain.certMode ?? 'DNS_WILDCARD', wildcardSans: domain.wildcardSans ?? [], acmeCredentialId: domain.acmeCredentialId ?? '' })}
            className="px-3 py-1.5 text-sm text-content-secondary hover:text-content-primary" data-testid="tls-cert-cancel">{t('common:cancel')}</button>
          <button type="button" onClick={() => c.save.mutate()} disabled={c.save.isPending} data-testid="tls-cert-save"
            className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm disabled:opacity-50">
            {c.save.isPending ? t('common:saving') : t('domains:certificate.saveConfig')}
          </button>
        </div>
      )}
    </div>
  );
}
