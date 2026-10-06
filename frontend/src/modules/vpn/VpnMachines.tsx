// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN → Machines outside the local network: list, state, revoke, purge revoked history. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { LockClosedIcon, PlusIcon, ClipboardDocumentIcon, Cog6ToothIcon } from '@heroicons/react/24/outline';
import { BTN_PRIMARY } from '../../lib/ui';
import { copyText } from '../../lib/clipboard';
import { formatDate, formatDateTime } from '../../utils/formatDate';
import { useConfirm } from '../../hooks/useConfirm';
import { vpnApi, machinesApi, type Machine } from './vpnApi';
import MachineStatusBadge from './MachineStatusBadge';

function MachineRow({ m, onRevoke, onRemove }: { m: Machine; onRevoke: (m: Machine) => void; onRemove: (m: Machine) => void }) {
  const { t } = useTranslation(['vpn', 'common']);
  return (
    <tr className="border-t border-border" data-testid={`machine-${m.name}`}>
      <td className="py-3 pr-4 font-medium text-content-primary">{m.name}</td>
      <td className="py-3 pr-4 font-mono text-sm text-content-secondary">{m.meshIp}</td>
      <td className="py-3 pr-4"><MachineStatusBadge status={m.status} /></td>
      <td className="py-3 pr-4 text-sm text-content-secondary">{m.lastSeenAt ? formatDateTime(m.lastSeenAt) : t('common:never')}</td>
      <td className="py-3 pr-4 text-sm text-content-secondary" data-testid="machine-backends">{m._count?.backends ?? 0}</td>
      <td className="py-3 pr-4 text-sm text-content-secondary">{m.platform}</td>
      <td className="py-3 pr-4 text-sm text-content-secondary">{m.status === 'REVOKED' ? '—' : formatDate(m.certExpiresAt)}</td>
      <td className="py-3 text-right">
        {m.status === 'REVOKED'
          ? <button type="button" className="text-sm text-content-secondary hover:text-content-primary" onClick={() => onRemove(m)}>{t('vpn:machines.remove')}</button>
          : <button type="button" className="text-sm text-red-400 hover:text-red-300" onClick={() => onRevoke(m)}>{t('vpn:machines.revoke')}</button>}
      </td>
    </tr>
  );
}

export default function VpnMachines() {
  const { t } = useTranslation(['vpn', 'common']);
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const [uninstall, setUninstall] = useState<{ name: string; command: string } | null>(null);
  const { data: vpn } = useQuery({ queryKey: ['vpn'], queryFn: vpnApi.get });
  const { data: machines = [], isLoading } = useQuery({
    queryKey: ['vpn-machines'], queryFn: machinesApi.list,
    refetchInterval: (q) => (q.state.data?.some((m) => m.status === 'PENDING') ? 5_000 : 30_000),
  });
  const refresh = () => { queryClient.invalidateQueries({ queryKey: ['vpn-machines'] }); queryClient.invalidateQueries({ queryKey: ['vpn'] }); };

  const revoke = useMutation({
    mutationFn: (m: Machine) => machinesApi.revoke(m.id),
    onSuccess: (r) => { toast.success(t('vpn:machines.revoked', { name: r.machine.name })); setUninstall({ name: r.machine.name, command: r.uninstallCommand }); refresh(); },
    onError: () => toast.error(t('vpn:machines.revokeFailed')),
  });
  const remove = useMutation({
    mutationFn: (m: Machine) => machinesApi.remove(m.id),
    onSuccess: refresh,
    onError: (e: { response?: { data?: { code?: string; backends?: Array<{ name: string }> } } }) => {
      const blocking = e.response?.data?.backends;
      toast.error(e.response?.data?.code === 'HAS_BACKENDS' && blocking
        ? t('vpn:machines.hasBackends', { count: blocking.length, names: blocking.map((b) => b.name).join(', ') })
        : t('common:errors.generic'));
    },
  });

  const askRevoke = async (m: Machine) => {
    const served = m._count?.backends ?? 0;
    // Its backends become unreachable: say how many before revoking.
    const message = served > 0 ? `${t('vpn:machines.revokeBackends', { count: served })}\n\n${t('vpn:machines.revokeMessage')}` : t('vpn:machines.revokeMessage');
    if (await confirm({ title: t('vpn:machines.revokeTitle', { name: m.name }), message, confirmLabel: t('vpn:machines.revoke'), variant: 'danger' })) revoke.mutate(m);
  };
  const askRemove = async (m: Machine) => {
    if (await confirm({ title: t('vpn:machines.removeTitle', { name: m.name }), message: t('vpn:machines.removeMessage'), confirmLabel: t('vpn:machines.remove'), variant: 'warning' })) remove.mutate(m);
  };
  const ready = !!vpn?.initialized && !!vpn.publicEndpoint;

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-content-primary flex items-center gap-2"><LockClosedIcon className="h-6 w-6" />{t('vpn:machines.title')}</h1>
          <p className="text-content-secondary mt-1 max-w-3xl">{t('vpn:machines.subtitle')}</p>
        </div>
        {ready && <Link to="/vpn/new" className={`${BTN_PRIMARY} inline-flex items-center gap-1.5`}><PlusIcon className="h-4 w-4" />{t('vpn:machines.enroll')}</Link>}
      </div>

      {vpn && !ready && (
        <div role="note" className="text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 flex flex-wrap items-center gap-3">
          <span>{t(vpn.initialized ? 'vpn:machines.needEndpoint' : 'vpn:machines.needActivation')}</span>
          <Link to="/settings?tab=vpn" className="inline-flex items-center gap-1 underline text-amber-200"><Cog6ToothIcon className="h-4 w-4" />{t('vpn:machines.openSettings')}</Link>
        </div>
      )}

      {uninstall && (
        <div className="bg-surface-secondary border border-border rounded-xl p-4 space-y-2" data-testid="uninstall-panel">
          <p className="text-sm text-content-secondary">{t('vpn:machines.uninstallHint', { name: uninstall.name })}</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-xs font-mono bg-surface-primary border border-border rounded p-2 overflow-x-auto whitespace-nowrap">{uninstall.command}</code>
            <button type="button" aria-label={t('vpn:copy')} className="p-2 text-content-secondary hover:text-content-primary" onClick={() => copyText(uninstall.command, t('vpn:copied'))}>
              <ClipboardDocumentIcon className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      <div className="bg-surface-secondary rounded-xl border border-border p-6 overflow-x-auto">
        {isLoading ? <p className="text-sm text-content-muted">{t('common:loading')}</p> : machines.length === 0 ? (
          <p className="text-sm text-content-muted" data-testid="machines-empty">{t('vpn:machines.empty')}</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="text-xs uppercase tracking-wider text-content-muted">
                {['name', 'vpnIp', 'status', 'lastSeen', 'backends', 'platform', 'certExpires'].map((k) => <th key={k} className="pb-2 pr-4 font-medium">{t(`vpn:machines.col.${k}`)}</th>)}
                <th />
              </tr>
            </thead>
            <tbody>{machines.map((m) => <MachineRow key={m.id} m={m} onRevoke={askRevoke} onRemove={askRemove} />)}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
