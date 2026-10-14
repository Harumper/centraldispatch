// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon, ExclamationTriangleIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { formatDateTime } from '../../utils/formatDate';

export interface LiveCertInfo {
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

interface LiveCertPanelProps {
  data: LiveCertInfo | undefined;
  isLoading: boolean;
  onRefresh: () => void;
}

/** Certificate actually served by Traefik, probed live (moved verbatim out of CertificateTab). Theme tokens, no fixed grey (follows light / dim / dark). */
export default function LiveCertPanel({ data, isLoading, onRefresh }: LiveCertPanelProps) {
  const { t } = useTranslation(['domains', 'common']);
  if (isLoading) {
    return (
      <div className="bg-surface-tertiary/50 border border-border-secondary rounded-lg p-4">
        <p className="text-sm text-content-secondary">{t('domains:liveCert.probing')}</p>
      </div>
    );
  }

  if (!data || !data.ok) {
    return (
      <div className="bg-red-500/10 border border-danger-border rounded-lg p-4 space-y-3">
        <div className="flex items-start gap-2">
          <ExclamationTriangleIcon className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm text-red-200 font-medium">{t('domains:liveCert.notReachable')}</p>
            <p className="text-xs text-content-secondary mt-1">
              {t('domains:liveCert.notReachableIntro')}{' '}
              <code className="text-red-200">{data?.hostname || '(unknown)'}</code>.
              {' '}{t('domains:liveCert.notReachableCauses')}
            </p>
            {data?.error && (
              <p className="text-xs text-danger mt-2 font-mono">{data.error}</p>
            )}
          </div>
          <button onClick={onRefresh}
            className="p-1.5 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded"
            title={t('domains:liveCert.recheck')}>
            <ArrowPathIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  const days = data.daysRemaining ?? 0;
  const tone = days > 14 ? 'green' : days > 0 ? 'amber' : 'red';
  const styles = {
    green: 'bg-green-500/10 border-success-border text-green-200',
    amber: 'bg-amber-500/10 border-warning-border text-amber-200',
    red: 'bg-red-500/10 border-danger-border text-red-200',
  }[tone];

  return (
    <div className={`border rounded-lg p-4 ${styles}`}>
      <div className="flex items-start gap-3">
        <ShieldCheckIcon className="h-5 w-5 flex-shrink-0 mt-0.5" />
        <div className="flex-1 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">
              {t('domains:liveCert.served')}
            </p>
            <button onClick={onRefresh}
              className="p-1.5 hover:bg-surface-tertiary/60 rounded"
              title={t('domains:liveCert.recheck')}>
              <ArrowPathIcon className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-y-1.5 gap-x-6 text-xs">
            <div className="text-content-secondary">{t('domains:liveCert.issuer')}</div><div className="text-content-primary">{data.issuer}</div>
            <div className="text-content-secondary">{t('domains:liveCert.subject')}</div><div className="text-content-primary font-mono">{data.subject}</div>
            <div className="text-content-secondary">{t('domains:liveCert.validFrom')}</div><div className="text-content-primary">{data.validFrom && formatDateTime(data.validFrom)}</div>
            <div className="text-content-secondary">{t('domains:liveCert.validTo')}</div><div className="text-content-primary">{data.validTo && formatDateTime(data.validTo)}</div>
            <div className="text-content-secondary">{t('domains:liveCert.daysRemaining')}</div>
            <div className="font-semibold">{t('domains:liveCert.days', { count: days })}{days <= 14 && days > 0 ? ` ${t('domains:liveCert.renewalUpcoming')}` : ''}{days <= 0 ? ` ${t('domains:liveCert.expired')}` : ''}</div>
            {data.serialNumber && (
              <><div className="text-content-secondary">{t('domains:liveCert.serial')}</div><div className="text-content-primary font-mono break-all" data-testid="live-serial">{data.serialNumber}</div></>
            )}
            {data.sans && data.sans.length > 0 && (
              <>
                <div className="text-content-secondary">SANs</div>
                <div className="text-content-primary font-mono text-xs break-all">{data.sans.slice(0, 8).join(', ')}{data.sans.length > 8 ? ` +${data.sans.length - 8}` : ''}</div>
              </>
            )}
          </div>
          <p className="text-xs text-content-muted mt-2 pt-2 border-t border-border">
            {t('domains:liveCert.probedVia')} <code>{data.hostname}</code>. {t('domains:liveCert.autoRenewed')}
          </p>
        </div>
      </div>
    </div>
  );
}
