// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Settings → VPN: start / stop the VPN service. Containment lot E1: the two VPN containers are declared in the compose
 * file (created once, never started by compose); CentralDispatch starts and stops them (vpnStack.ts). A failure to start
 * is shown as it is (stack not declared, docker access…), and the server leaves no half stack.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { PlayIcon, StopIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { BTN_PRIMARY, BTN_SECONDARY } from '../../lib/ui';
import { vpnApi, type VpnView } from './vpnApi';

type ApiError = { response?: { data?: { error?: string } } };

export default function VpnServiceControls({ view }: { view: VpnView }) {
  const { t } = useTranslation('vpn');
  const queryClient = useQueryClient();
  const onError = (e: ApiError) => {
    queryClient.invalidateQueries({ queryKey: ['vpn'] });
    toast.error(t('service.failed', { error: e.response?.data?.error ?? '?' }));
  };
  const start = useMutation({ mutationFn: vpnApi.start, onSuccess: (v) => { queryClient.setQueryData(['vpn'], v); toast.success(t('toasts.started')); }, onError });
  const stop = useMutation({ mutationFn: vpnApi.stop, onSuccess: (v) => { queryClient.setQueryData(['vpn'], v); toast.success(t('toasts.stopped')); }, onError });
  const busy = start.isPending || stop.isPending;
  return (
    <div className="space-y-2" data-testid="vpn-service">
      {view.serviceEnabled ? (
        <button type="button" className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`} onClick={() => stop.mutate()} disabled={busy}>
          <StopIcon className="h-4 w-4" /> {stop.isPending ? t('service.stopping') : t('service.stop')}
        </button>
      ) : (
        <button type="button" className={`${BTN_PRIMARY} inline-flex items-center gap-1.5`} onClick={() => start.mutate()} disabled={busy}>
          <PlayIcon className="h-4 w-4" /> {start.isPending ? t('service.starting') : t('service.start')}
        </button>
      )}
      <p className="text-xs text-content-muted">{t('service.hint')}</p>
      {view.stackLegacy && (
        <p className="text-xs text-warning" data-testid="vpn-stack-legacy">{t('service.legacy')}</p>
      )}
      {view.stackError && (
        <p role="alert" className="flex items-start gap-2 text-sm text-danger bg-danger-bg border border-danger-border rounded-lg p-3" data-testid="vpn-stack-error">
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" /><span>{t('service.failed', { error: view.stackError })}</span>
        </p>
      )}
    </div>
  );
}
