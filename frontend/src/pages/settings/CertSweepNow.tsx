// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificates top refonte lot 2 — in Settings → Certificates → Surveillance, next to the sweep's schedule:
 * « Run the sweep now » (the existing POST /cert-manager/check — the API's probe sweep, one at a time) and
 * when the last sweep finished. Moved here from the certificates page: it refreshes the SERVED state the
 * canvas and the dashboard show, not the inventory.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { certManagerApi } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { getApiErrorMessage } from '../../lib/apiError';
import { formatAgo, formatDateTime } from '../../utils/formatDate';

export default function CertSweepNow({ lastRunAt }: { lastRunAt: string | null | undefined }) {
  const { t } = useTranslation('settings');
  const queryClient = useQueryClient();
  const canWrite = useAuthStore((s) => s.hasPermission('settings:write'));
  const sweep = useMutation({
    mutationFn: certManagerApi.check,
    onSuccess: (r) => {
      toast.success(t('maintenance.certs.sweep.done', { count: r.checked }));
      ['app-settings', 'domains'].forEach((k) => queryClient.invalidateQueries({ queryKey: [k] })); // the finish time, the served states
    },
    onError: (e) => toast.error(getApiErrorMessage(e, t('maintenance.certs.sweep.failed'))),
  });
  return (
    <div className="md:col-span-2 flex flex-wrap items-center gap-3" data-testid="cert-sweep-now">
      {canWrite && (
        <button type="button" onClick={() => sweep.mutate()} disabled={sweep.isPending} data-testid="cert-sweep-run"
          className="inline-flex items-center gap-1 px-3 py-2 text-sm bg-surface-tertiary hover:bg-surface-tertiary/70 text-content-primary rounded-lg disabled:opacity-50 disabled:cursor-not-allowed">
          <MagnifyingGlassIcon className={`h-4 w-4 ${sweep.isPending ? 'animate-pulse' : ''}`} />
          {sweep.isPending ? t('maintenance.certs.sweep.running') : t('maintenance.certs.sweep.run')}
        </button>
      )}
      <span className="text-xs text-content-muted" data-testid="cert-sweep-last">
        {lastRunAt
          ? t('maintenance.certs.sweep.last', { date: formatDateTime(lastRunAt), ago: formatAgo(lastRunAt) })
          : t('maintenance.certs.sweep.never')}
      </span>
      {sweep.data && <span className="text-xs text-content-muted" data-testid="cert-sweep-result">{t('maintenance.certs.sweep.result', { count: sweep.data.checked, ok: sweep.data.statuses.OK ?? 0 })}</span>}
    </div>
  );
}
