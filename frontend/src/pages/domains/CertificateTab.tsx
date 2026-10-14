// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { certificateApi, settingsApi } from '../../services/api';
import CertModeSelector from './CertModeSelector';
import IssuanceModeSelector from './IssuanceModeSelector';
import { certModeWarnings, isCertModeLocked, perHostCertCount } from '../../lib/certMode';
import { isLocalDomainName } from './wizard/localDomain';
import { useAcmeStatus } from '../../hooks/useAcmeStatus';
import WildcardSansSection from './WildcardSansSection';
import TerminationSection from './TerminationSection';
import TransitTlsSection from './transit/TransitTlsSection';
import AcmeLogsPanel from './AcmeLogsPanel';
import LiveCertPanel, { type LiveCertInfo } from './LiveCertPanel';
import type { Domain, CertificateType, Route, AppSettings } from '../../types';
import type { DomainFormData } from './GeneralTab';

interface WildcardAnalysis {
  missingWildcards?: { wildcard: string; subdomains: string[] }[];
  routesAnalyzed: number;
}

interface CertificateTabProps {
  domain: Domain;
  /** Enabled/disabled routes of the domain (per-host cert count, wildcard-only warning). */
  routes?: Route[];
  formData: DomainFormData;
  setFormData: React.Dispatch<React.SetStateAction<DomainFormData>>;
  wildcardAnalysis: WildcardAnalysis | null;
  isAnalyzingWildcards: boolean;
  onSyncWildcards: () => void;
  isSyncingWildcards: boolean;
  onSaveCertConfig: () => void;
}

// Labels: "Let's Encrypt" is a proper noun; NONE resolves to common:none at render time.
const CERT_TYPES: { value: CertificateType; label: string; descKey: string; recommended?: boolean }[] = [
  { value: 'LETSENCRYPT', label: "Let's Encrypt", descKey: 'domains:certificate.letsencryptDesc', recommended: true },
  { value: 'NONE', label: '', descKey: 'domains:certificate.noneDesc' },
];

const CERT_COLORS: Record<CertificateType, string> = {
  LETSENCRYPT: 'badge-success',
  NONE: 'badge-danger',
};

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';
const sectionTitle = 'text-sm font-semibold text-neutral uppercase tracking-wider';

export default function CertificateTab({ domain, routes = [], formData, setFormData, wildcardAnalysis, isAnalyzingWildcards, onSyncWildcards, isSyncingWildcards, onSaveCertConfig }: CertificateTabProps) {
  const { t } = useTranslation(['domains', 'common']);
  const certTypeLabel = (ct: { value: CertificateType; label: string }) => ct.label || t('common:none');
  // Live TLS handshake — works for any cert type. Cached 60 s to avoid hammering.
  const liveCert = useQuery<LiveCertInfo>({
    queryKey: ['domain-live-cert', domain?.id],
    queryFn: () => certificateApi.getLiveCertificate(domain.id).then((r: { data: LiveCertInfo }) => r.data),
    enabled: !!domain?.id,
    staleTime: 60_000,
    retry: false,
  });

  // Lot A4: the per-domain ACME mode, its lock (internal domain) and its warnings.
  const { data: appSettings } = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then((r: { data: AppSettings }) => r.data) });
  const { data: acmeStatus } = useAcmeStatus();
  const modeLocked = isCertModeLocked({ localName: isLocalDomainName(domain.name, appSettings?.dnsLocalSuffixes), localZone: domain.localZone });
  const effectiveMode = modeLocked ? 'DNS_WILDCARD' : formData.certMode;
  const modeWarnings = certModeWarnings({ certMode: effectiveMode, routes, dns01Configured: acmeStatus?.dns01Configured });

  const acmeLogs = useQuery<{ lines: Array<{ type: string; message: string }>; error?: string }>({
    queryKey: ['domain-acme-logs', domain?.id],
    queryFn: () => certificateApi.getAcmeLogs(domain.id).then((r: { data: { lines: Array<{ type: string; message: string }>; error?: string } }) => r.data),
    enabled: !!domain?.id && domain?.certificateType === 'LETSENCRYPT',
    staleTime: 30_000,
    retry: false,
  });

  return (
    <div className="space-y-8">
      {/* Certificate Type Config */}
      <section className="border-b border-border pb-6">
        <h4 className={sectionTitle}>{t('domains:certificate.certificateConfig')}</h4>
        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-sm text-content-secondary mb-1">{t('domains:certificate.certificateType')}</label>
            <select value={formData.certificateType}
              onChange={e => setFormData({ ...formData, certificateType: e.target.value as CertificateType })}
              className={inputClass}>
              {CERT_TYPES.map(ct => (
                <option key={ct.value} value={ct.value}>
                  {certTypeLabel(ct)}{ct.recommended ? `  ⭐ ${t('domains:certMode.recommended')}` : ''}
                </option>
              ))}
            </select>
            <p className="text-xs text-content-muted mt-1">
              {t(CERT_TYPES.find(ct => ct.value === formData.certificateType)?.descKey ?? '')}
            </p>
          </div>
          {formData.certificateType === 'LETSENCRYPT' && (
            <CertModeSelector value={effectiveMode} locked={modeLocked} warnings={modeWarnings} certCount={perHostCertCount(routes)}
              onChange={(certMode) => setFormData({ ...formData, certMode })} />
          )}
          {formData.certificateType === 'LETSENCRYPT' && (
            <IssuanceModeSelector domainName={domain.name} certMode={effectiveMode} locked={modeLocked} value={formData.acmeCredentialId}
              onChange={(acmeCredentialId) => setFormData({ ...formData, acmeCredentialId })} />
          )}
          {formData.certificateType === 'LETSENCRYPT' && effectiveMode === 'DNS_WILDCARD' && (
            <WildcardSansSection formData={formData} setFormData={setFormData} editingDomain={domain}
              wildcardAnalysis={wildcardAnalysis} isAnalyzingWildcards={isAnalyzingWildcards}
              onSyncWildcards={onSyncWildcards} isSyncingWildcards={isSyncingWildcards} />
          )}
          <div className="flex justify-end">
            <button type="button" onClick={onSaveCertConfig}
              className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 text-white transition-colors">
              {t('domains:certificate.saveConfig')}
            </button>
          </div>
        </div>
      </section>

      {/* Lot 5: TLS termination (Master or Dispatcher) — a domain served by a Dispatcher behind a Master only */}
      {domain.certificateType === 'LETSENCRYPT' && <TerminationSection domain={domain} />}

      {/* Vue transit TLS (T2): the path of every service from the Internet to its backend, each segment typed */}
      <TransitTlsSection domain={domain} />

      {/* Certificate Status & Actions */}
      <section>
        <h4 className={sectionTitle}>{t('domains:certificate.certificateStatus')}</h4>
        <div className="mt-4 space-y-4">
          <div className="bg-surface-tertiary/50 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-content-secondary">{t('domains:certificate.type')}</span>
              <span className={`px-2 py-1 rounded text-sm ${CERT_COLORS[domain.certificateType]}`}>
                {(() => { const ct = CERT_TYPES.find(c => c.value === domain.certificateType); return ct ? certTypeLabel(ct) : null; })()}
              </span>
            </div>
          </div>

          {domain.certificateType === 'LETSENCRYPT' && (
            <>
              <LiveCertPanel
                data={liveCert.data}
                isLoading={liveCert.isLoading}
                onRefresh={() => liveCert.refetch()}
              />
              <AcmeLogsPanel
                lines={acmeLogs.data?.lines || []}
                error={acmeLogs.data?.error}
                isLoading={acmeLogs.isLoading}
                onRefresh={() => acmeLogs.refetch()}
              />
            </>
          )}
          {domain.certificateType === 'NONE' && (
            <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-4">
              <p className="text-sm text-content-secondary">{t('domains:certificate.noTls')}</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
