import { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { certificateApi, domainApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import {
  ArrowDownTrayIcon, ShieldCheckIcon, ExclamationTriangleIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/outline';
import WildcardSansSection from './WildcardSansSection';
import type { Domain, CertificateType } from '../../types';
import type { DomainFormData } from './GeneralTab';
import { formatDateTime } from '../../utils/formatDate';

interface CertificateInfo {
  exists: boolean;
  filesExist?: boolean;
  certificate?: { generatedAt: string; expiresAt: string };
}

interface LiveCertInfo {
  ok: boolean;
  hostname: string;
  subject?: string;
  issuer?: string;
  validFrom?: string;
  validTo?: string;
  daysRemaining?: number;
  sans?: string[];
  serialNumber?: string;
  error?: string;
}

interface WildcardAnalysis {
  missingWildcards?: { wildcard: string; subdomains: string[] }[];
  routesAnalyzed: number;
}

interface CertificateTabProps {
  domain: Domain;
  formData: DomainFormData;
  setFormData: React.Dispatch<React.SetStateAction<DomainFormData>>;
  wildcardAnalysis: WildcardAnalysis | null;
  isAnalyzingWildcards: boolean;
  onSyncWildcards: () => void;
  isSyncingWildcards: boolean;
  onSaveCertConfig: () => void;
}

interface AcmeLogsPanelProps {
  lines: Array<{ type: string; message: string }>;
  error?: string;
  isLoading: boolean;
  onRefresh: () => void;
}

function AcmeLogsPanel({ lines, error, isLoading, onRefresh }: AcmeLogsPanelProps) {
  const [open, setOpen] = useState(false);
  const errorLines = lines.filter(l => /error|fail|invalid|denied|rate ?limit/i.test(l.message));
  const recentError = errorLines[errorLines.length - 1];

  return (
    <div className="bg-gray-700/30 border border-gray-600 rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between p-3 hover:bg-gray-700/50 transition-colors text-left"
      >
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-300 font-medium">Recent ACME activity</span>
          {recentError && !open && (
            <span className="text-xs px-2 py-0.5 bg-red-500/20 text-red-300 rounded">
              {errorLines.length} error{errorLines.length === 1 ? '' : 's'} in the last log window
            </span>
          )}
          {!recentError && lines.length > 0 && !open && (
            <span className="text-xs px-2 py-0.5 bg-green-500/20 text-green-300 rounded">
              {lines.length} line{lines.length === 1 ? '' : 's'}, no error
            </span>
          )}
        </div>
        <span className="text-xs text-gray-500">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div className="border-t border-gray-600 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs text-gray-400">
              Filtered Traefik logs matching the domain or ACME keywords. Last 40 entries.
            </p>
            <button onClick={onRefresh} disabled={isLoading}
              className="text-xs text-primary-400 hover:text-primary-300">
              {isLoading ? 'Loading…' : 'Refresh'}
            </button>
          </div>
          {error && (
            <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded p-2">
              {error}
            </div>
          )}
          {lines.length === 0 && !error && (
            <p className="text-xs text-gray-500 italic">No ACME-related lines in the recent log window.</p>
          )}
          {lines.length > 0 && (
            <pre className="bg-gray-900 text-xs text-gray-300 p-3 rounded overflow-x-auto max-h-80">
              {lines.map((l, i) => (
                <div key={i} className={/error|fail/i.test(l.message) ? 'text-red-300' : ''}>
                  {l.message}
                </div>
              ))}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

interface LiveCertPanelProps {
  data: LiveCertInfo | undefined;
  isLoading: boolean;
  onRefresh: () => void;
}

function LiveCertPanel({ data, isLoading, onRefresh }: LiveCertPanelProps) {
  if (isLoading) {
    return (
      <div className="bg-gray-700/30 border border-gray-600 rounded-lg p-4">
        <p className="text-sm text-gray-400">Probing the certificate served by Traefik…</p>
      </div>
    );
  }

  if (!data || !data.ok) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 space-y-3">
        <div className="flex items-start gap-2">
          <ExclamationTriangleIcon className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm text-red-200 font-medium">Certificate not reachable</p>
            <p className="text-xs text-gray-400 mt-1">
              Traefik did not present a certificate when we connected to{' '}
              <code className="text-red-200">{data?.hostname || '(unknown)'}</code>.
              {' '}Common causes: route not deployed yet, ACME challenge failed, OVH credentials missing,
              or no public DNS / split-DNS configured for the domain.
            </p>
            {data?.error && (
              <p className="text-xs text-red-300 mt-2 font-mono">{data.error}</p>
            )}
          </div>
          <button onClick={onRefresh}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
            title="Re-check now">
            <ArrowPathIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  const days = data.daysRemaining ?? 0;
  const tone = days > 14 ? 'green' : days > 0 ? 'amber' : 'red';
  const styles = {
    green: 'bg-green-500/10 border-green-500/30 text-green-200',
    amber: 'bg-amber-500/10 border-amber-500/30 text-amber-200',
    red: 'bg-red-500/10 border-red-500/30 text-red-200',
  }[tone];

  return (
    <div className={`border rounded-lg p-4 ${styles}`}>
      <div className="flex items-start gap-3">
        <ShieldCheckIcon className="h-5 w-5 flex-shrink-0 mt-0.5" />
        <div className="flex-1 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">
              Certificate served by Traefik
            </p>
            <button onClick={onRefresh}
              className="p-1.5 hover:bg-white/10 rounded"
              title="Re-check now">
              <ArrowPathIcon className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-y-1.5 gap-x-6 text-xs">
            <div className="text-gray-400">Issuer</div><div className="text-gray-200">{data.issuer}</div>
            <div className="text-gray-400">Subject</div><div className="text-gray-200 font-mono">{data.subject}</div>
            <div className="text-gray-400">Valid from</div><div className="text-gray-200">{data.validFrom && formatDateTime(data.validFrom)}</div>
            <div className="text-gray-400">Valid to</div><div className="text-gray-200">{data.validTo && formatDateTime(data.validTo)}</div>
            <div className="text-gray-400">Days remaining</div>
            <div className="font-semibold">{days} day{days === 1 ? '' : 's'}{days <= 14 && days > 0 ? ' — renewal upcoming' : ''}{days <= 0 ? ' — EXPIRED' : ''}</div>
            {data.sans && data.sans.length > 0 && (
              <>
                <div className="text-gray-400">SANs</div>
                <div className="text-gray-200 font-mono text-xs break-all">{data.sans.slice(0, 8).join(', ')}{data.sans.length > 8 ? ` +${data.sans.length - 8}` : ''}</div>
              </>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-2 pt-2 border-t border-white/10">
            Probed live via TLS handshake against <code>{data.hostname}</code>. Certificates are automatically obtained and renewed by Traefik.
          </p>
        </div>
      </div>
    </div>
  );
}

const CERT_TYPES: { value: CertificateType; label: string; desc: string; recommended?: boolean }[] = [
  { value: 'LETSENCRYPT', label: "Let's Encrypt", desc: 'Automatic certificate, publicly trusted. Pair with split-DNS for LAN-only setups (see Documentation → Local DNS).', recommended: true },
  { value: 'MKCERT', label: 'mkcert', desc: 'Locally-trusted certificate for offline / no-public-domain setups. Requires installing the CA root on every device.' },
  { value: 'MANUAL', label: 'Manual', desc: 'Manually provided certificate' },
  { value: 'NONE', label: 'None', desc: 'No TLS certificate' },
];

const CERT_COLORS: Record<CertificateType, string> = {
  LETSENCRYPT: 'bg-green-500/20 text-green-300',
  MKCERT: 'bg-purple-500/20 text-purple-300',
  MANUAL: 'bg-gray-500/20 text-gray-300',
  NONE: 'bg-red-500/20 text-red-300',
};

const inputClass = 'w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';
const sectionTitle = 'text-sm font-semibold text-gray-300 uppercase tracking-wider';

export default function CertificateTab({ domain, formData, setFormData, wildcardAnalysis, isAnalyzingWildcards, onSyncWildcards, isSyncingWildcards, onSaveCertConfig }: CertificateTabProps) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [certInfo, setCertInfo] = useState<CertificateInfo | null>(null);

  useEffect(() => {
    if (domain?.id) {
      certificateApi.getCertificate(domain.id)
        .then((res: { data: CertificateInfo }) => setCertInfo(res.data))
        .catch(() => setCertInfo(null));
    }
  }, [domain?.id]);

  // Live TLS handshake — works for any cert type. Cached 60 s to avoid hammering.
  const liveCert = useQuery<LiveCertInfo>({
    queryKey: ['domain-live-cert', domain?.id],
    queryFn: () => certificateApi.getLiveCertificate(domain.id).then((r: { data: LiveCertInfo }) => r.data),
    enabled: !!domain?.id,
    staleTime: 60_000,
    retry: false,
  });

  const acmeLogs = useQuery<{ lines: Array<{ type: string; message: string }>; error?: string }>({
    queryKey: ['domain-acme-logs', domain?.id],
    queryFn: () => certificateApi.getAcmeLogs(domain.id).then((r: { data: { lines: Array<{ type: string; message: string }>; error?: string } }) => r.data),
    enabled: !!domain?.id && domain?.certificateType === 'LETSENCRYPT',
    staleTime: 30_000,
    retry: false,
  });

  const generateCertMutation = useMutation({
    mutationFn: () => certificateApi.generateCertificate(domain.id),
    onSuccess: () => {
      toast.success('Certificate generated');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      queryClient.invalidateQueries({ queryKey: ['domain', domain.id] });
      certificateApi.getCertificate(domain.id).then((r: { data: CertificateInfo }) => setCertInfo(r.data)).catch(() => {});
    },
    onError: (e: { response?: { data?: { error?: string } } }) => toast.error(e.response?.data?.error || 'Failed'),
  });

  const deleteCertMutation = useMutation({
    mutationFn: () => certificateApi.deleteCertificate(domain.id),
    onSuccess: () => { toast.success('Certificate deleted'); setCertInfo(null); },
  });

  const downloadCaRoot = async () => {
    try {
      const r = await certificateApi.downloadCaRoot();
      const blob = new Blob([r.data], { type: 'application/x-pem-file' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'centraldispatch-ca.pem'; a.click();
      window.URL.revokeObjectURL(url);
      toast.success('CA root downloaded');
    } catch { toast.error('Failed to download CA root'); }
  };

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
            {certInfo?.exists && certInfo.certificate && (
              <>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-sm text-gray-400">Generated</span>
                  <span className="text-gray-300">{formatDateTime(certInfo.certificate.generatedAt)}</span>
                </div>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-sm text-gray-400">Expires</span>
                  <span className="text-gray-300">{formatDateTime(certInfo.certificate.expiresAt)}</span>
                </div>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-sm text-gray-400">Files</span>
                  <span className={certInfo.filesExist ? 'text-green-400' : 'text-red-400'}>{certInfo.filesExist ? 'OK' : 'Missing'}</span>
                </div>
              </>
            )}
          </div>

          {domain.certificateType === 'MKCERT' && (
            <div className="flex gap-3">
              {!certInfo?.exists ? (
                <button onClick={() => generateCertMutation.mutate()} disabled={generateCertMutation.isPending}
                  className="px-4 py-2 bg-green-600 rounded-lg hover:bg-green-700 text-white transition-colors">
                  {generateCertMutation.isPending ? 'Generating...' : 'Generate Certificate'}
                </button>
              ) : (
                <>
                  <button onClick={() => generateCertMutation.mutate()} disabled={generateCertMutation.isPending}
                    className="px-4 py-2 bg-yellow-600 rounded-lg hover:bg-yellow-700 text-white transition-colors">
                    {generateCertMutation.isPending ? 'Regenerating...' : 'Regenerate'}
                  </button>
                  <button onClick={async () => { if (await confirm({ title: 'Delete Certificate', message: 'Delete this certificate?', confirmLabel: 'Delete', variant: 'danger' })) deleteCertMutation.mutate(); }}
                    className="px-4 py-2 bg-red-600 rounded-lg hover:bg-red-700 text-white transition-colors">Delete</button>
                </>
              )}
              <button onClick={downloadCaRoot} className="px-4 py-2 bg-gray-600 rounded-lg hover:bg-gray-500 text-white transition-colors flex items-center">
                <ArrowDownTrayIcon className="h-4 w-4 mr-2" />CA Root
              </button>
            </div>
          )}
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
