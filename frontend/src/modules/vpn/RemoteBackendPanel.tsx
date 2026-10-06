// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Backend detail → VPN tab of a REMOTE backend (VPN module, lazy): live state of its machine
 * (pending / connected / access cut), emergency « cut VPN access » (keeps the backend), and
 * deletion (revokes first; blocked while services — even archived ones — still use it).
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ArrowPathIcon, NoSymbolIcon, TrashIcon } from '@heroicons/react/24/outline';
import Gate from '../../components/Gate';
import { useConfirm } from '../../hooks/useConfirm';
import { formatDate, formatDateTime } from '../../utils/formatDate';
import { remoteApi, type VpnState, type BlockingService, type Enrollment } from './vpnApi';
import EnrollmentWindow from './EnrollmentWindow';

const STATE_STYLE: Record<VpnState, string> = {
  PENDING: 'bg-amber-500/20 text-amber-300', ACTIVE: 'bg-green-500/20 text-green-300', REVOKED: 'bg-red-500/20 text-red-300',
};
type DeleteError = { response?: { data?: { code?: string; services?: BlockingService[] } } };

export default function RemoteBackendPanel({ backendId, onDeleted }: { backendId: string; onDeleted: () => void }) {
  const { t } = useTranslation(['vpn', 'common']);
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [blocking, setBlocking] = useState<BlockingService[] | null>(null);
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
  const remove = useMutation({
    mutationFn: () => remoteApi.remove(backendId),
    onSuccess: () => { toast.success(t('vpn:panel.deleted')); refresh(); onDeleted(); },
    onError: (e: DeleteError) => {
      if (e.response?.data?.code === 'HAS_SERVICES') setBlocking(e.response.data.services ?? []);
      else toast.error(t('vpn:remote.errors.generic'));
    },
  });

  if (!s) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;
  const askCut = async () => {
    if (await confirm({ title: t('vpn:panel.cutTitle'), message: t('vpn:panel.cutMessage'), confirmLabel: t('vpn:panel.cut'), variant: 'danger' })) cut.mutate();
  };
  const askDelete = async () => {
    setBlocking(null);
    if (await confirm({ title: t('vpn:panel.deleteTitle'), message: t('vpn:panel.deleteMessage'), confirmLabel: t('common:delete'), variant: 'danger' })) remove.mutate();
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
        <div className="p-4 bg-red-500/5 border border-red-500/30 rounded-lg space-y-3">
          <p className="text-sm text-content-secondary">{t('vpn:panel.deleteHelp')}</p>
          {blocking && (
            <div role="alert" className="text-sm text-yellow-300 bg-yellow-500/10 border border-yellow-500/20 rounded-lg p-3" data-testid="remote-blocking">
              <p>{t('vpn:panel.blocked')}</p>
              <ul className="list-disc list-inside mt-1">
                {blocking.map((b) => <li key={b.id}>{b.name}{b.archived && ` ${t('vpn:panel.archived')}`}</li>)}
              </ul>
              <p className="mt-2 text-xs">{t(blocking.some((b) => b.archived) ? 'vpn:panel.blockedArchivedHint' : 'vpn:panel.blockedHint')}</p>
            </div>
          )}
          <button type="button" onClick={askDelete} disabled={remove.isPending}
            className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 rounded-lg text-white disabled:opacity-50">
            <TrashIcon className="h-4 w-4" />{t('vpn:panel.delete')}
          </button>
        </div>
      </Gate>
    </div>
  );
}
