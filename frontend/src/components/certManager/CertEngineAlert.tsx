// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The certificate engine (cd-certs) in trouble, where an operator looks — the dashboard, the TLS / SSL page — not only
 * in Settings › Certificates › Engine: the API could not bring it in line with itself (a recreate / pull / Docker
 * failure, recorded as driftReason — it keeps running its previous version, or none), or it no longer beats (down).
 * Nothing when all is well, nor for whoever cannot read the settings (the status route needs settings:read). The
 * Recreate button (settings:write) is the manual safety net; the API also retries at its next start.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { certManagerApi } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { certSettingsPath } from '../../lib/settingsSections';
import { BTN_PRIMARY } from '../../lib/ui';

export default function CertEngineAlert({ withLink = true }: { withLink?: boolean }) {
  const { t } = useTranslation('settings');
  const queryClient = useQueryClient();
  const canRead = useAuthStore((s) => s.hasPermission('settings:read'));
  const canWrite = useAuthStore((s) => s.hasPermission('settings:write'));
  const { data } = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus, enabled: canRead, retry: false, refetchInterval: 30_000 });
  const recreate = useMutation({
    mutationFn: certManagerApi.recreate,
    onSuccess: () => { toast.success(t('certManager.recreated')); queryClient.invalidateQueries({ queryKey: ['cert-manager'] }); },
    onError: () => toast.error(t('certManager.recreateFailed')),
  });

  const failure = data?.state?.driftReason;
  const down = !!data?.state && !data.alive; // a state that once beat (or a recorded failure) and no recent heartbeat
  if (!failure && !down) return null;
  return (
    <div role="alert" data-testid="cert-engine-alert" className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger">
      <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="font-medium">{t(failure ? 'certManager.alert.failedTitle' : 'certManager.alert.downTitle')}</p>
        <p className="text-content-secondary break-words" data-testid="cert-engine-alert-detail">
          {failure ? t('certManager.alert.failed', { reason: failure }) : t('certManager.alert.down')}
        </p>
      </div>
      {canWrite && (
        <button type="button" onClick={() => recreate.mutate()} disabled={recreate.isPending} className={`${BTN_PRIMARY} text-sm`}>{t('certManager.recreate')}</button>
      )}
      {withLink && <Link to={certSettingsPath('engine')} className="text-link hover:text-link-hover">{t('certManager.alert.details')} →</Link>}
    </div>
  );
}
