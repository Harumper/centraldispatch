// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Enroll a machine outside the local network: name it, copy the ONE command (it carries the
 * machine's private key — shown once, never stored), run it on the machine, then watch it
 * join the VPN (pending → active).
 */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { LockClosedIcon, ClipboardDocumentIcon, ExclamationTriangleIcon, CheckCircleIcon } from '@heroicons/react/24/outline';
import NewPageHeader from '../../components/NewPageHeader';
import { INPUT_CLASS, BTN_PRIMARY, BTN_SECONDARY } from '../../lib/ui';
import { copyText } from '../../lib/clipboard';
import { machinesApi, type Machine } from './vpnApi';

type ApiError = { response?: { data?: { code?: string } } };

function WaitForJoin({ machine }: { machine: Machine }) {
  const { t } = useTranslation('vpn');
  const { data } = useQuery({
    queryKey: ['vpn-machine-check', machine.id], queryFn: () => machinesApi.check(machine.id), initialData: machine,
    refetchInterval: (q) => (q.state.data?.status === 'PENDING' ? 4_000 : false),
  });
  if (data?.status === 'ACTIVE') {
    return (
      <div className="flex items-center gap-2 text-green-300 bg-green-500/10 border border-green-500/30 rounded-lg p-4" data-testid="machine-joined">
        <CheckCircleIcon className="h-5 w-5" />{t('enroll.joined', { name: machine.name, ip: machine.meshIp })}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 text-content-secondary bg-surface-tertiary/50 rounded-lg p-4" data-testid="machine-waiting">
      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary-500" />{t('enroll.waiting')}
    </div>
  );
}

export default function VpnMachineNew() {
  const { t } = useTranslation(['vpn', 'common']);
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [result, setResult] = useState<{ machine: Machine; command: string } | null>(null);
  const enroll = useMutation({
    mutationFn: () => machinesApi.enroll(name.trim()),
    onSuccess: (r) => { setResult(r); queryClient.invalidateQueries({ queryKey: ['vpn-machines'] }); queryClient.invalidateQueries({ queryKey: ['vpn'] }); },
    onError: (e: ApiError) => toast.error(t(`vpn:enroll.errors.${e.response?.data?.code ?? 'generic'}`, { defaultValue: t('common:errors.generic') })),
  });
  const submit = (ev: FormEvent) => { ev.preventDefault(); if (name.trim()) enroll.mutate(); };

  return (
    <div className="p-4 sm:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <NewPageHeader title={t('vpn:enroll.title')} description={t('vpn:enroll.description')} icon={LockClosedIcon}
          crumbs={[{ label: t('vpn:machines.title'), to: '/vpn' }, { label: t('vpn:enroll.title') }]} />

        {!result ? (
          <form onSubmit={submit} className="bg-surface-secondary rounded-xl border border-border p-6 space-y-4">
            <div>
              <label htmlFor="machine-name" className="block text-sm text-content-secondary mb-1">{t('vpn:enroll.name')}</label>
              <input id="machine-name" className={INPUT_CLASS} value={name} maxLength={63} placeholder="site-b-server" onChange={(e) => setName(e.target.value)} />
              <p className="text-xs text-content-muted mt-1">{t('vpn:enroll.nameHint')}</p>
            </div>
            <p className="text-xs text-content-muted">{t('vpn:enroll.requirements')}</p>
            <div className="flex gap-2">
              <button type="submit" className={BTN_PRIMARY} disabled={!name.trim() || enroll.isPending}>{enroll.isPending ? t('common:creating') : t('vpn:enroll.generate')}</button>
              <Link to="/vpn" className={BTN_SECONDARY}>{t('common:cancel')}</Link>
            </div>
          </form>
        ) : (
          <div className="bg-surface-secondary rounded-xl border border-border p-6 space-y-4">
            <div role="alert" className="flex items-start gap-2 text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
              <ExclamationTriangleIcon className="h-5 w-5 shrink-0" /><span>{t('vpn:enroll.onceWarning')}</span>
            </div>
            <p className="text-sm text-content-secondary">{t('vpn:enroll.runIt', { ip: result.machine.meshIp })}</p>
            <div className="relative">
              <pre className="text-xs font-mono bg-surface-primary border border-border rounded-lg p-3 pr-12 whitespace-pre-wrap break-all max-h-48 overflow-y-auto" data-testid="enroll-command">{result.command}</pre>
              <button type="button" aria-label={t('vpn:copy')} className="absolute top-2 right-2 p-2 text-content-secondary hover:text-content-primary"
                onClick={() => copyText(result.command, t('vpn:copied'))}><ClipboardDocumentIcon className="h-5 w-5" /></button>
            </div>
            <WaitForJoin machine={result.machine} />
            <Link to="/vpn" className={BTN_SECONDARY}>{t('vpn:enroll.backToList')}</Link>
          </div>
        )}
      </div>
    </div>
  );
}
