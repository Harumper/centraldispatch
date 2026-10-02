// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { certificateApi, settingsApi } from '../../services/api';
import CertModeSelector from './CertModeSelector';
import IssuanceModeSelector from './IssuanceModeSelector';
import { certModeWarnings, isCertModeLocked, perHostCertCount } from '../../lib/certMode';
import { isLocalDomainName } from './wizard/localDomain';
import { useAcmeStatus } from '../../hooks/useAcmeStatus';
import WildcardSansSection from './WildcardSansSection';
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

const CERT_TYPES: { value: CertificateType; label: string; desc: string; recommended?: boolean }[] = [
  { value: 'LETSENCRYPT', label: "Let's Encrypt", desc: 'Automatic certificate, publicly trusted. Pair with split-DNS for LAN-only setups (see Documentation → Local DNS).', recommended: true },
  { value: 'NONE', label: 'None', desc: 'No TLS certificate' },
];

const CERT_COLORS: Record<CertificateType, string> = {
  LETSENCRYPT: 'bg-green-500/20 text-green-300',
  NONE: 'bg-red-500/20 text-red-300',
};

const inputClass = 'w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';
const sectionTitle = 'text-sm font-semibold text-gray-300 uppercase tracking-wider';

export default function CertificateTab({ domain, routes = [], formData, setFormData, wildcardAnalysis, isAnalyzingWildcards, onSyncWildcards, isSyncingWildcards, onSaveCertConfig }: CertificateTabProps) {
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
      <section className="border-b border-gray-700 pb-6">
        <h4 className={sectionTitle}>Certificate Configuration</h4>
        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-sm text-gray-400 mb-1">Certificate Type</label>
            <select value={formData.certificateType}
              onChange={e => setFormData({ ...formData, certificateType: e.target.value as CertificateType })}
              className={inputClass}>
              {CERT_TYPES.map(t => (
                <option key={t.value} value={t.value}>
                  {t.label}{t.recommended ? '  ⭐ recommended' : ''}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">
              {CERT_TYPES.find(t => t.value === formData.certificateType)?.desc}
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
              Save Certificate Config
            </button>
          </div>
        </div>
      </section>

      {/* Certificate Status & Actions */}
      <section>
        <h4 className={sectionTitle}>Certificate Status</h4>
        <div className="mt-4 space-y-4">
          <div className="bg-gray-700/50 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-gray-400">Type</span>
              <span className={`px-2 py-1 rounded text-sm ${CERT_COLORS[domain.certificateType]}`}>
                {CERT_TYPES.find(t => t.value === domain.certificateType)?.label}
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
              <p className="text-sm text-gray-400">No TLS — traffic will be unencrypted.</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
