// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot CM — the cert-manager's recent jobs and their outcome. */
import { useTranslation } from 'react-i18next';
import type { CertJob } from '../../../services/certManagerApi';

const STATUS_CLASS: Record<CertJob['status'], string> = {
  PENDING: 'bg-surface-tertiary text-content-secondary', RUNNING: 'bg-cyan-500/20 text-cyan-300',
  DONE: 'bg-green-500/20 text-green-300', FAILED: 'bg-red-500/20 text-red-300',
};

export default function CertJobsList({ jobs }: { jobs: CertJob[] }) {
  const { t } = useTranslation('settings');
  if (!jobs.length) return null;
  return (
    <div className="mt-6">
      <h3 className="text-sm font-medium text-content-secondary mb-2">{t('certManager.jobs')}</h3>
      <ul className="space-y-1 text-sm">
        {jobs.slice(0, 10).map((j) => (
          <li key={j.id} className="flex flex-wrap items-center gap-2" data-testid="cert-job">
            <span className={`text-xs px-2 py-1 rounded ${STATUS_CLASS[j.status]}`}>{j.status}</span>
            <span className="text-content-primary">{j.kind}</span>
            <span className="text-content-muted text-xs">{new Date(j.createdAt).toLocaleString()}</span>
            {j.error && <span className="text-red-400 text-xs break-all">{j.error}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
