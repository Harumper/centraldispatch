// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2a — « Renew now », the same action on the inventory row and the detail: a RENEW job, followed
 * to its outcome. Absent for an account that may not write jobs; otherwise disabled WITH its reason
 * when it could not run (the cert-manager down or inert, a key the consumer holds).
 */
import { useTranslation } from 'react-i18next';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { certManagerApi } from '../../services/api';
import type { CertManagerStatus, ManagedCertificate } from '../../services/certManagerApi';
import { useAuthStore } from '../../stores/authStore';
import { useCertJob } from './useCertJob';
import JobStatus from './JobStatus';
import { engineBlocker } from './certJobUi';

export default function RenewButton({ cert, status, compact = false }: { cert: ManagedCertificate; status: CertManagerStatus | undefined; compact?: boolean }) {
  const { t } = useTranslation('certificates');
  const canWrite = useAuthStore((s) => s.hasPermission('settings:write'));
  const { start, job, refusal, busy } = useCertJob();
  if (!canWrite) return null;
  const blocker = cert.custody !== 'CENTRAL' ? 'isolated' : engineBlocker(status);
  const reason = blocker ? t(`actions.blocked.${blocker}`) : undefined;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => start(() => certManagerApi.renew(cert.id))} disabled={!!blocker || busy} title={reason ?? t('actions.renew')}
        aria-label={t('actions.renew')} data-testid="cert-renew"
        className={compact
          ? 'p-1.5 rounded-lg text-primary-400 hover:bg-surface-tertiary disabled:opacity-40 disabled:cursor-not-allowed'
          : 'inline-flex items-center gap-1 px-4 py-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg'}>
        <ArrowPathIcon className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />{!compact && t('actions.renew')}
      </button>
      {!compact && reason && <span className="text-xs text-content-muted" data-testid="renew-blocked">{reason}</span>}
      <JobStatus job={job} refusal={refusal} />
    </span>
  );
}
