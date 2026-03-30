import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { certificateApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import type { Domain, CertificateType } from '../../types';

interface CertificateInfo {
  exists: boolean;
  filesExist?: boolean;
  certificate?: {
    generatedAt: string;
    expiresAt: string;
  };
}

interface CertificateTabProps {
  domain: Domain;
}

const CERT_TYPE_LABELS: Record<CertificateType, { label: string; color: string }> = {
  LETSENCRYPT: { label: "Let's Encrypt", color: 'bg-green-500/20 text-green-300' },
  MKCERT: { label: 'mkcert', color: 'bg-purple-500/20 text-purple-300' },
  MANUAL: { label: 'Manual', color: 'bg-gray-500/20 text-gray-300' },
  NONE: { label: 'None', color: 'bg-red-500/20 text-red-300' },
};

export default function CertificateTab({ domain }: CertificateTabProps) {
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

  const generateCertMutation = useMutation({
    mutationFn: (domainId: string) => certificateApi.generateCertificate(domainId),
    onSuccess: () => {
      toast.success('Certificate generated');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      if (domain?.id) {
        certificateApi.getCertificate(domain.id)
          .then((res: { data: CertificateInfo }) => setCertInfo(res.data))
          .catch(() => {});
      }
    },
    onError: (error: { response?: { data?: { error?: string } } }) => {
      toast.error(error.response?.data?.error || 'Failed to generate certificate');
    },
  });

  const deleteCertMutation = useMutation({
    mutationFn: (domainId: string) => certificateApi.deleteCertificate(domainId),
    onSuccess: () => { toast.success('Certificate deleted'); setCertInfo(null); },
  });

  const downloadCaRoot = async (): Promise<void> => {
    try {
      const response = await certificateApi.downloadCaRoot();
      const blob = new Blob([response.data], { type: 'application/x-pem-file' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'traefik-manager-ca.pem';
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('CA root downloaded');
    } catch {
      toast.error('Failed to download CA root');
    }
  };

  const certLabel = CERT_TYPE_LABELS[domain.certificateType];

  return (
    <div className="space-y-4">
      <div className="bg-gray-700/50 rounded-lg p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-gray-400">Certificate Type</span>
          <span className={`px-2 py-1 rounded text-sm ${certLabel?.color}`}>{certLabel?.label}</span>
        </div>
        {certInfo?.exists && certInfo.certificate && (
          <>
            <div className="flex items-center justify-between mt-2">
              <span className="text-sm text-gray-400">Generated At</span>
              <span className="text-gray-300">{new Date(certInfo.certificate.generatedAt).toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between mt-2">
              <span className="text-sm text-gray-400">Expires At</span>
              <span className="text-gray-300">{new Date(certInfo.certificate.expiresAt).toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between mt-2">
              <span className="text-sm text-gray-400">Files Exist</span>
              <span className={certInfo.filesExist ? 'text-green-400' : 'text-red-400'}>
                {certInfo.filesExist ? 'Yes' : 'No'}
              </span>
            </div>
          </>
        )}
      </div>

      {domain.certificateType === 'MKCERT' && (
        <div className="space-y-4">
          <p className="text-sm text-gray-400">
            mkcert generates locally-trusted SSL certificates for development. Install the CA root certificate on your devices to trust these certificates.
          </p>
          <div className="flex gap-3">
            {!certInfo?.exists ? (
              <button type="button" onClick={() => generateCertMutation.mutate(domain.id)}
                className="px-4 py-2 bg-green-600 rounded-lg hover:bg-green-700 transition-colors text-white"
                disabled={generateCertMutation.isPending}>
                {generateCertMutation.isPending ? 'Generating...' : 'Generate Certificate'}
              </button>
            ) : (
              <>
                <button type="button" onClick={() => generateCertMutation.mutate(domain.id)}
                  className="px-4 py-2 bg-yellow-600 rounded-lg hover:bg-yellow-700 transition-colors text-white"
                  disabled={generateCertMutation.isPending}>
                  {generateCertMutation.isPending ? 'Regenerating...' : 'Regenerate'}
                </button>
                <button type="button"
                  onClick={async () => { if (await confirm({ title: 'Delete Certificate', message: 'Delete this certificate?', confirmLabel: 'Delete', variant: 'danger' })) deleteCertMutation.mutate(domain.id); }}
                  className="px-4 py-2 bg-red-600 rounded-lg hover:bg-red-700 transition-colors text-white">Delete</button>
              </>
            )}
            <button type="button" onClick={downloadCaRoot}
              className="px-4 py-2 bg-gray-600 rounded-lg hover:bg-gray-500 transition-colors text-white flex items-center">
              <ArrowDownTrayIcon className="h-4 w-4 mr-2" />Download CA Root
            </button>
          </div>
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
            <h4 className="text-blue-400 font-medium mb-2">How to trust certificates</h4>
            <ol className="text-sm text-gray-400 list-decimal list-inside space-y-1">
              <li>Download the CA root certificate</li>
              <li>Install it in your OS/browser trust store</li>
              <li>Generate certificate for this domain</li>
              <li>Deploy Traefik config to use the certificate</li>
            </ol>
          </div>
        </div>
      )}

      {domain.certificateType === 'LETSENCRYPT' && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-4">
          <h4 className="text-green-400 font-medium mb-2">Let's Encrypt</h4>
          <p className="text-sm text-gray-400">
            Certificates are automatically obtained and renewed by Traefik. Make sure DNS is properly configured and the domain is accessible from the internet.
          </p>
        </div>
      )}

      {domain.certificateType === 'NONE' && (
        <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-4">
          <h4 className="text-yellow-400 font-medium mb-2">No TLS</h4>
          <p className="text-sm text-gray-400">This domain will not use TLS/SSL. Traffic will be unencrypted.</p>
        </div>
      )}
    </div>
  );
}
