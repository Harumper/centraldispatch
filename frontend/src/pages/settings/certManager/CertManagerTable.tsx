// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot CM — the certificates the cert-manager manages (names and dates, never a key), each renewable now. */
import { useTranslation } from 'react-i18next';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import type { ManagedCertificate } from '../../../services/certManagerApi';

interface Props { certificates: ManagedCertificate[]; canRenew: boolean; pending: Set<string>; onRenew: (id: string) => void }

const daysLeft = (iso: string) => Math.floor((new Date(iso).getTime() - Date.now()) / 86_400_000);

export default function CertManagerTable({ certificates, canRenew, pending, onRenew }: Props) {
  const { t } = useTranslation('settings');
  if (!certificates.length) return <p className="text-sm text-content-muted">{t('certManager.noCertificates')}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-content-muted border-b border-border">
            <th className="py-2 pr-3">{t('certManager.colNames')}</th>
            <th className="py-2 pr-3">{t('certManager.colExpires')}</th>
            <th className="py-2 pr-3">{t('certManager.colMode')}</th>
            <th className="py-2 pr-3">{t('certManager.colHealth')}</th>
            <th className="py-2" />
          </tr>
        </thead>
        <tbody>
          {certificates.map((c) => {
            const left = daysLeft(c.notAfter);
            return (
              <tr key={c.id} className="border-b border-border/50 align-top" data-testid="cert-row">
                <td className="py-2 pr-3 text-content-primary break-all">{c.names.join(', ')}</td>
                <td className={`py-2 pr-3 whitespace-nowrap ${left < 0 ? 'text-red-400' : left < 30 ? 'text-yellow-400' : 'text-content-secondary'}`}>
                  {new Date(c.notAfter).toLocaleDateString()} <span className="text-xs">({t('certManager.daysLeft', { count: left })})</span>
                </td>
                <td className="py-2 pr-3 whitespace-nowrap">
                  <span className="text-xs px-2 py-1 rounded bg-cyan-500/20 text-cyan-300">{c.challenge}</span>{' '}
                  <span className="text-xs px-2 py-1 rounded bg-surface-tertiary text-content-secondary">{c.custody}</span>
                </td>
                <td className="py-2 pr-3">
                  {c.renewFailures > 0
                    ? <span className="text-red-400" title={c.lastError ?? ''}>{t('certManager.failures', { count: c.renewFailures })}</span>
                    : <span className="text-green-400">{t('certManager.ok')}</span>}
                </td>
                <td className="py-2 text-right">
                  {canRenew && c.custody === 'CENTRAL' && (
                    <button onClick={() => onRenew(c.id)} disabled={pending.has(c.id)}
                      className="inline-flex items-center gap-1 px-3 py-1 text-xs bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg transition-colors">
                      <ArrowPathIcon className={`h-4 w-4 ${pending.has(c.id) ? 'animate-spin' : ''}`} />{t('certManager.renew')}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
