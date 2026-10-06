// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Backend wizard, REMOTE branch (VPN module, lazy). Enrollment is a step: name → the
 * backend is created (pending) and the copy-once command is shown → wait for the machine
 * to join → optional port test. Leaving at any point after enrolling is fine: the backend
 * exists, shows « VPN · pending » and can be deleted.
 */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ClipboardDocumentIcon, ExclamationTriangleIcon, CheckCircleIcon, XCircleIcon, Cog6ToothIcon } from '@heroicons/react/24/outline';
import { INPUT_CLASS, BTN_PRIMARY, BTN_SECONDARY } from '../../lib/ui';
import { copyText } from '../../lib/clipboard';
import { vpnApi, remoteApi, type RemotePortTest } from './vpnApi';

type ApiError = { response?: { data?: { code?: string } } };
interface Enrolled { id: string; name: string; meshIp: string; command: string }

function PortTest({ backendId }: { backendId: string }) {
  const { t } = useTranslation('vpn');
  const [port, setPort] = useState('');
  const [result, setResult] = useState<RemotePortTest | null>(null);
  const n = Number(port);
  const test = useMutation({ mutationFn: () => remoteApi.test(backendId, n), onSuccess: setResult, onError: () => toast.error(t('remote.errors.generic')) });
  const Icon = result?.port.responds ? CheckCircleIcon : XCircleIcon;
  return (
    <div className="space-y-2">
      <label htmlFor="remote-port" className="block text-sm text-content-secondary">{t('remote.portOptional')}</label>
      <div className="flex gap-2">
        <input id="remote-port" type="number" min={1} max={65535} className={INPUT_CLASS} value={port} placeholder="8080" onChange={(e) => { setPort(e.target.value); setResult(null); }} />
        <button type="button" className={BTN_SECONDARY} disabled={!Number.isInteger(n) || n < 1 || n > 65535 || test.isPending} onClick={() => test.mutate()}>{t('remote.test')}</button>
      </div>
      <p className="text-xs text-content-muted">{t('remote.portHint')}</p>
      {result && (
        <p className={`flex items-center gap-2 text-sm ${result.port.responds ? 'text-green-300' : 'text-red-300'}`} data-testid="remote-port-result">
          <Icon className="h-4 w-4" />{t(result.port.responds ? 'remote.portResponds' : 'remote.portSilent', { port: result.port.number, ms: result.port.responseTimeMs })}
        </p>
      )}
    </div>
  );
}

function CommandStep({ enrolled, onDone }: { enrolled: Enrolled; onDone: (id: string) => void }) {
  const { t } = useTranslation('vpn');
  const { data } = useQuery({
    queryKey: ['vpn-remote-state', enrolled.id], queryFn: () => remoteApi.check(enrolled.id),
    refetchInterval: (q) => (q.state.data?.state === 'ACTIVE' ? false : 4_000),
  });
  const joined = data?.state === 'ACTIVE';
  return (
    <div className="bg-surface-secondary rounded-xl border border-border p-8 space-y-5" data-testid="remote-command-step">
      <div role="alert" className="flex items-start gap-2 text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
        <ExclamationTriangleIcon className="h-5 w-5 shrink-0" /><span>{t('remote.onceWarning')}</span>
      </div>
      <p className="text-sm text-content-secondary">{t('remote.runIt', { ip: enrolled.meshIp })}</p>
      <div className="relative">
        <pre className="text-xs font-mono bg-surface-primary border border-border rounded-lg p-3 pr-12 whitespace-pre-wrap break-all max-h-48 overflow-y-auto" data-testid="remote-command">{enrolled.command}</pre>
        <button type="button" aria-label={t('copy')} className="absolute top-2 right-2 p-2 text-content-secondary hover:text-content-primary" onClick={() => copyText(enrolled.command, t('copied'))}>
          <ClipboardDocumentIcon className="h-5 w-5" />
        </button>
      </div>
      {joined ? (
        <>
          <p className="flex items-center gap-2 text-green-300 bg-green-500/10 border border-green-500/30 rounded-lg p-3" data-testid="remote-joined">
            <CheckCircleIcon className="h-5 w-5" />{t('remote.joined', { name: enrolled.name, ip: enrolled.meshIp })}
          </p>
          <PortTest backendId={enrolled.id} />
        </>
      ) : (
        <p className="flex items-center gap-3 text-content-secondary bg-surface-tertiary/50 rounded-lg p-3" data-testid="remote-waiting">
          <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary-500" />{t('remote.waiting')}
        </p>
      )}
      <div className="flex justify-end gap-3 pt-4 border-t border-border">
        <button type="button" className={joined ? BTN_PRIMARY : BTN_SECONDARY} onClick={() => onDone(enrolled.id)}>{t(joined ? 'remote.finish' : 'remote.finishLater')}</button>
      </div>
      {!joined && <p className="text-xs text-content-muted text-right">{t('remote.finishLaterHint')}</p>}
    </div>
  );
}

export default function RemoteBackendWizard({ onDone, onCancel }: { onDone: (id: string) => void; onCancel: () => void }) {
  const { t } = useTranslation(['vpn', 'common']);
  const queryClient = useQueryClient();
  const { data: vpn, isLoading } = useQuery({ queryKey: ['vpn'], queryFn: vpnApi.get });
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [enrolled, setEnrolled] = useState<Enrolled | null>(null);
  const enroll = useMutation({
    mutationFn: () => remoteApi.enroll({ name: name.trim(), description: description.trim() || null }),
    onSuccess: (r) => { setEnrolled({ id: r.backend.id, name: r.backend.name, meshIp: r.backend.host, command: r.command }); queryClient.invalidateQueries({ queryKey: ['backends'] }); },
    onError: (e: ApiError) => toast.error(t(`vpn:remote.errors.${e.response?.data?.code ?? 'generic'}`, { defaultValue: t('vpn:remote.errors.generic') })),
  });

  if (isLoading) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;
  if (enrolled) return <CommandStep enrolled={enrolled} onDone={onDone} />;
  if (!vpn?.initialized || !vpn.publicEndpoint) {
    return (
      <div role="note" className="bg-surface-secondary rounded-xl border border-border p-8 space-y-3" data-testid="remote-not-configured">
        <p className="text-sm text-content-secondary">{t(vpn?.initialized ? 'vpn:remote.needEndpoint' : 'vpn:remote.needActivation')}</p>
        <Link to="/settings?tab=vpn" className={`${BTN_PRIMARY} inline-flex items-center gap-1.5`}><Cog6ToothIcon className="h-4 w-4" />{t('vpn:remote.openSettings')}</Link>
      </div>
    );
  }
  const submit = (ev: FormEvent) => { ev.preventDefault(); if (name.trim()) enroll.mutate(); };
  return (
    <form onSubmit={submit} className="bg-surface-secondary rounded-xl border border-border p-8 space-y-6" data-testid="remote-name-step">
      <div>
        <label htmlFor="remote-name" className="block text-sm text-content-secondary mb-1">{t('vpn:remote.name')} *</label>
        <input id="remote-name" className={INPUT_CLASS} value={name} maxLength={63} placeholder="nas-site-b" onChange={(e) => setName(e.target.value)} />
        <p className="text-xs text-content-muted mt-1">{t('vpn:remote.nameHint')}</p>
      </div>
      <div>
        <label htmlFor="remote-description" className="block text-sm text-content-secondary mb-1">{t('vpn:remote.description')}</label>
        <input id="remote-description" className={INPUT_CLASS} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <p className="text-xs text-content-muted">{t('vpn:remote.requirements')}</p>
      <div className="flex justify-end gap-3 pt-4 border-t border-border">
        <button type="button" onClick={onCancel} className="px-4 py-2 text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
        <button type="submit" className={BTN_PRIMARY} disabled={!name.trim() || enroll.isPending}>{enroll.isPending ? t('common:creating') : t('vpn:remote.enroll')}</button>
      </div>
    </form>
  );
}
