// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-2a — where an action stands: refused (and why), requested, running, done, failed (and why). */
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import type { CertJob } from '../../services/certManagerApi';
import { JOB_STATUS_CLASS } from './certJobUi';


export default function JobStatus({ job, refusal }: { job?: CertJob; refusal?: string | null }) {
  const { t } = useTranslation('certificates');
  if (refusal) return <p className="text-xs text-red-300 break-words" role="alert" data-testid="action-refused">{t('jobs.refused', { reason: refusal })}</p>;
  if (!job) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-xs" data-testid="job-status">
      <span className={clsx('px-2 py-1 rounded', JOB_STATUS_CLASS[job.status])}>{t(`jobs.status.${job.status}`)}</span>
      {job.status === 'FAILED' && job.error && <span className="text-red-300 [overflow-wrap:anywhere]">{job.error}</span>}
    </span>
  );
}
