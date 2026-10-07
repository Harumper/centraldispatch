// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend detail → VPN tab of a REMOTE backend (VPN module, lazy): live state of its machine
 * (pending / connected / access cut), a new enrollment command while it waits, emergency
 * « cut VPN access » (keeps the backend), and deletion in place (RemoteDeleteSection).
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ArrowPathIcon, NoSymbolIcon } from '@heroicons/react/24/outline';
import Gate from '../../components/Gate';
import { useConfirm } from '../../hooks/useConfirm';
import { formatDate, formatDateTime } from '../../utils/formatDate';
import { remoteApi, type VpnState, type Enrollment } from './vpnApi';
import RemoteDeleteSection from './RemoteDeleteSection';
import EnrollmentWindow from './EnrollmentWindow';

const STATE_STYLE: Record<VpnState, string> = {
  PENDING: 'bg-amber-500/20 text-amber-300', ACTIVE: 'bg-green-500/20 text-green-300', REVOKED: 'bg-red-500/20 text-red-300',
};

export default function RemoteBackendPanel({ backendId, onDeleted }: { backendId: string; onDeleted: () => void }) {
  const { t } = useTranslation(['vpn', 'common']);
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const { data: s } = useQuery({ queryKey: ['vpn-remote-state', backendId], queryFn: () => remoteApi.state(backendId), refetchInterval: 10_000 });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['vpn-remote-state', backendId] });
    queryClient.invalidateQueries({ queryKey: ['backend', backendId] });
    queryClient.invalidateQueries({ queryKey: ['backends'] });
  };
  const check = useMutation({ mutationFn: () => remoteApi.check(backendId), onSuccess: refresh });
  const relaunch = useMutation({
    mutationFn: () => remoteApi.relaunch(backendId),
    onSuccess: (e) => { setEnrollment(e); refresh(); },
    onError: () => toast.error(t('vpn:remote.errors.generic')),
  });
  const cut = useMutation({
    mutationFn: () => remoteApi.cut(backendId),
    onSuccess: () => { toast.success(t('vpn:panel.cutDone')); refresh(); },
    onError: () => toast.error(t('vpn:remote.errors.generic')),
  });

  if (!s) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;
  const askCut = async () => {
    if (await confirm({ title: t('vpn:panel.cutTitle'), message: t('vpn:panel.cutMessage'), confirmLabel: t('vpn:panel.cut'), variant: 'danger' })) cut.mutate();
  };

  return (
    <div className="space-y-6" data-testid="remote-panel">
      <div className="bg-surface-tertiary/50 rounded-lg px-4 divide-y divide-border">
        <div className="flex items-center justify-between py-3">
          <span className="text-sm text-content-secondary">{t('vpn:panel.state')}</span>
          <span className={`text-xs px-2 py-1 rounded ${STATE_STYLE[s.state]}`} data-testid="remote-state">{t(`vpn:state.${s.state}`)}</span>
        </div>
        <div className="flex items-center justify-between py-3"><span className="text-sm text-content-secondary">{t('vpn:panel.address')}</span><span className="font-mono text-sm">{s.meshIp}</span></div>
        <div className="flex items-center justify-between py-3"><span className="text-sm text-content-secondary">{t('vpn:panel.lastSeen')}</span><span className="text-sm">{s.lastSeenAt ? formatDateTime(s.lastSeenAt) : t('common:never')}</span></div>
        <div className="flex items-center justify-between py-3">
          <span className="text-sm text-content-secondary">{t(s.state === 'REVOKED' ? 'vpn:panel.cutAt' : 'vpn:panel.certExpires')}</span>
          <span className="text-sm">{s.state === 'REVOKED' || s.certExpiresAt ? formatDate(s.state === 'REVOKED' ? s.revokedAt : s.certExpiresAt) : t('vpn:panel.certNotIssued')}</span>
        </div>
      </div>
      <button type="button" onClick={() => check.mutate()} disabled={check.isPending || s.state === 'REVOKED'}
        className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-surface-secondary border border-border hover:border-primary-500 rounded-lg disabled:opacity-50">
        <ArrowPathIcon className={`h-4 w-4 ${check.isPending ? 'animate-spin' : ''}`} />{t('vpn:panel.checkNow')}
      </button>

      {s.state === 'PENDING' && (
        <Gate permission="backends:write">
          <div className="p-4 bg-surface-tertiary/50 border border-border rounded-lg space-y-3" data-testid="remote-enroll-again">
            {enrollment ? (
              <EnrollmentWindow enrollment={enrollment} live={s.enrollment} onRelaunch={() => relaunch.mutate()} relaunching={relaunch.isPending} />
            ) : (
              <>
                <p className="text-sm text-content-secondary">{t('vpn:panel.enrollHelp')}</p>
                <button type="button" onClick={() => relaunch.mutate()} disabled={relaunch.isPending} className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-surface-secondary border border-border hover:border-primary-500 rounded-lg disabled:opacity-50">
                  <ArrowPathIcon className={`h-4 w-4 ${relaunch.isPending ? 'animate-spin' : ''}`} />{t('vpn:panel.enrollAgain')}
                </button>
              </>
            )}
          </div>
        </Gate>
      )}
      <Gate permission="backends:write">
        <div className="p-4 bg-red-500/5 border border-red-500/30 rounded-lg space-y-3">
          <p className="text-sm text-content-secondary">{t('vpn:panel.cutHelp')}</p>
          <button type="button" onClick={askCut} disabled={s.state === 'REVOKED' || cut.isPending}
            className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 rounded-lg text-white disabled:opacity-50">
            <NoSymbolIcon className="h-4 w-4" />{t('vpn:panel.cut')}
          </button>
        </div>
      </Gate>
      <Gate permission="backends:delete">
        <RemoteDeleteSection backendId={backendId} onDeleted={() => { refresh(); onDeleted(); }} />
      </Gate>
    </div>
  );
}
