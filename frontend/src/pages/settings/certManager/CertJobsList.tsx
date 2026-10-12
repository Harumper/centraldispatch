// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot CM — the cert-manager's recent jobs and their outcome. Lot UI-2a: named, timed, the failed one's reason. */
import { useTranslation } from 'react-i18next';
import type { CertJob } from '../../../services/certManagerApi';
import { JOB_STATUS_CLASS } from '../../certificates/certJobUi';
import { formatDateTime } from '../../../utils/formatDate';

const seconds = (j: CertJob) => (j.startedAt && j.finishedAt ? Math.max(0, Math.round((Date.parse(j.finishedAt) - Date.parse(j.startedAt)) / 1000)) : null);

export default function CertJobsList({ jobs }: { jobs: CertJob[] }) {
  const { t } = useTranslation(['settings', 'certificates']);
  if (!jobs.length) return null;
  return (
    <div className="mt-6">
      <h3 className="text-sm font-medium text-content-secondary mb-2">{t('settings:certManager.jobs')}</h3>
      <ul className="space-y-1 text-sm">
        {jobs.slice(0, 10).map((j) => (
          <li key={j.id} className="flex flex-wrap items-center gap-2" data-testid="cert-job">
            <span className={`text-xs px-2 py-1 rounded ${JOB_STATUS_CLASS[j.status]}`}>{t(`certificates:jobs.status.${j.status}`)}</span>
            <span className="text-content-primary">{t(`certificates:jobs.kind.${j.kind}`)}</span>
            <span className="text-content-muted text-xs">{formatDateTime(j.createdAt)}</span>
            {seconds(j) !== null && <span className="text-content-muted text-xs">{t('certificates:jobs.took', { count: seconds(j)! })}</span>}
            {j.requestedBy && <span className="text-content-muted text-xs">{t('certificates:jobs.by', { who: j.requestedBy })}</span>}
            {j.error && <span className="text-red-400 text-xs [overflow-wrap:anywhere]">{j.error}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
