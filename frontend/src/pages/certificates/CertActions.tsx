// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2a — the inventory's lifecycle actions: issue what no certificate covers yet (a job the
 * cert-manager runs, followed to its outcome), re-check the served certificates now (the API's probe
 * sweep). For accounts that may write jobs; a blocked action says why. Trim: no « Issue… » of a free
 * name set any more (a footgun for the Let's Encrypt weekly limits) — renewals stay per certificate.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { SparklesIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { certManagerApi } from '../../services/api';
import type { CertManagerStatus } from '../../services/certManagerApi';
import { useAuthStore } from '../../stores/authStore';
import { getApiErrorMessage } from '../../lib/apiError';
import { useCertJob } from './useCertJob';
import { engineBlocker } from './certJobUi';
import JobStatus from './JobStatus';

const btn = 'inline-flex items-center gap-1 px-3 py-2 text-sm bg-surface-tertiary hover:bg-surface-tertiary/70 text-content-primary rounded-lg disabled:opacity-50 disabled:cursor-not-allowed';

export default function CertActions({ status }: { status: CertManagerStatus | undefined }) {
  const { t } = useTranslation('certificates');
  const queryClient = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission('settings:write'));
  const missing = useCertJob();
  const check = useMutation({
    mutationFn: certManagerApi.check,
    onSuccess: (r) => { toast.success(t('check.done', { count: r.checked })); queryClient.invalidateQueries({ queryKey: ['domains'] }); },
    onError: (e) => toast.error(getApiErrorMessage(e, t('check.failed'))),
  });
  if (!canWrite) return null;
  const blocker = engineBlocker(status);
  const reason = blocker ? t(`actions.blocked.${blocker}`) : null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3" role="group" aria-label={t('actions.label')}>
        <button type="button" className={btn} disabled={!!blocker || missing.busy} title={reason ?? undefined} onClick={() => missing.start(certManagerApi.issueMissing)}>
          <SparklesIcon className="h-4 w-4" />{t('actions.issueMissing')}
        </button>
        <JobStatus job={missing.job} refusal={missing.refusal} />
        <button type="button" className={btn} disabled={check.isPending} onClick={() => check.mutate()} data-testid="cert-recheck">
          <MagnifyingGlassIcon className={`h-4 w-4 ${check.isPending ? 'animate-pulse' : ''}`} />{check.isPending ? t('check.running') : t('actions.recheck')}
        </button>
        {check.data && <span className="text-xs text-content-muted" data-testid="check-result">{t('check.result', { count: check.data.checked, ok: check.data.statuses.OK ?? 0 })}</span>}
        {reason && <span className="text-xs text-yellow-300" data-testid="actions-blocked">{reason}</span>}
      </div>
    </div>
  );
}
