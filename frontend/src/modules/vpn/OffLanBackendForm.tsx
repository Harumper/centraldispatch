// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Backend wizard, « outside the local network (via VPN) » branch — lazy, VPN module only.
 * Pick an enrolled machine, test that it joined and that the service port answers on its
 * VPN address, then create: the host is the machine's VPN address (set server-side).
 */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/outline';
import { INPUT_CLASS, BTN_PRIMARY, BTN_SECONDARY } from '../../lib/ui';
import { machinesApi, offlanApi, type OffLanTest } from './vpnApi';

type ApiError = { response?: { data?: { code?: string; backendId?: string } } };

function Check({ ok, label }: { ok: boolean; label: string }) {
  const Icon = ok ? CheckCircleIcon : XCircleIcon;
  return <li className={`flex items-center gap-2 text-sm ${ok ? 'text-green-300' : 'text-red-300'}`}><Icon className="h-4 w-4" />{label}</li>;
}

export default function OffLanBackendForm({ onCreated, onCancel }: { onCreated: (id: string) => void; onCancel: () => void }) {
  const { t } = useTranslation(['vpn', 'common']);
  const { data: machines = [], isLoading } = useQuery({ queryKey: ['vpn-machines'], queryFn: machinesApi.list });
  const active = machines.filter((m) => m.status === 'ACTIVE');
  const pending = machines.filter((m) => m.status === 'PENDING').length;
  const [meshNodeId, setMeshNodeId] = useState('');
  const [port, setPort] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [result, setResult] = useState<(OffLanTest & { for: string }) | null>(null);
  const [existingId, setExistingId] = useState<string | null>(null);
  const portNum = Number(port);
  const key = `${meshNodeId}:${port}`;
  const tested = result?.for === key && result.reachable;

  const test = useMutation({
    mutationFn: () => offlanApi.test(meshNodeId, portNum),
    onSuccess: (r) => setResult({ ...r, for: key }),
    onError: () => toast.error(t('common:errors.generic')),
  });
  const create = useMutation({
    mutationFn: () => offlanApi.create({ meshNodeId, name: name.trim(), description: description.trim() || null }),
    onSuccess: (b) => onCreated(b.id),
    onError: (e: ApiError) => {
      const code = e.response?.data?.code;
      if (code === 'BACKEND_EXISTS') setExistingId(e.response?.data?.backendId ?? null);
      toast.error(t(`vpn:offlan.errors.${code ?? 'generic'}`, { defaultValue: t('common:errors.generic') }));
    },
  });

  if (isLoading) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;
  if (active.length === 0) {
    return (
      <div className="bg-surface-secondary rounded-xl border border-border p-8 space-y-3" data-testid="offlan-no-machine">
        <p className="text-sm text-content-secondary">{t('vpn:offlan.noMachine')}{pending > 0 && ` ${t('vpn:offlan.pendingMachines', { count: pending })}`}</p>
        <Link to="/vpn/new" className={BTN_PRIMARY}>{t('vpn:machines.enroll')}</Link>
      </div>
    );
  }
  const submit = (ev: FormEvent) => { ev.preventDefault(); if (tested && name.trim()) create.mutate(); };
  const portValid = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535;

  return (
    <form onSubmit={submit} className="bg-surface-secondary rounded-xl border border-border p-8 space-y-6" data-testid="offlan-form">
      <div>
        <label htmlFor="offlan-machine" className="block text-sm text-content-secondary mb-1">{t('vpn:offlan.machine')} *</label>
        <select id="offlan-machine" className={INPUT_CLASS} value={meshNodeId} onChange={(e) => { setMeshNodeId(e.target.value); setExistingId(null); }}>
          <option value="">{t('vpn:offlan.chooseMachine')}</option>
          {active.map((m) => <option key={m.id} value={m.id}>{m.name} — {m.meshIp}</option>)}
        </select>
        <p className="text-xs text-content-muted mt-1">{t('vpn:offlan.machineHint')}</p>
      </div>
      <div>
        <label htmlFor="offlan-port" className="block text-sm text-content-secondary mb-1">{t('vpn:offlan.port')} *</label>
        <div className="flex gap-2">
          <input id="offlan-port" type="number" min={1} max={65535} className={INPUT_CLASS} value={port} placeholder="8080" onChange={(e) => setPort(e.target.value)} />
          <button type="button" className={BTN_SECONDARY} disabled={!meshNodeId || !portValid || test.isPending} onClick={() => test.mutate()}>{t('vpn:offlan.test')}</button>
        </div>
        <p className="text-xs text-content-muted mt-1">{t('vpn:offlan.portHint')}</p>
        {result?.for === key && (
          <ul className="mt-3 space-y-1" data-testid="offlan-test-result">
            <Check ok={result.machine.joined} label={t(result.machine.joined ? 'vpn:offlan.machineJoined' : 'vpn:offlan.machineNotJoined', { name: result.machine.name })} />
            {result.machine.joined && <Check ok={result.port.responds} label={t(result.port.responds ? 'vpn:offlan.portResponds' : 'vpn:offlan.portSilent', { port: result.port.number, ip: result.machine.meshIp, ms: result.port.responseTimeMs })} />}
          </ul>
        )}
      </div>
      <div>
        <label htmlFor="offlan-name" className="block text-sm text-content-secondary mb-1">{t('vpn:offlan.name')} *</label>
        <input id="offlan-name" className={INPUT_CLASS} value={name} placeholder="nas-site-b" onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label htmlFor="offlan-description" className="block text-sm text-content-secondary mb-1">{t('vpn:offlan.description')}</label>
        <input id="offlan-description" className={INPUT_CLASS} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      {existingId && <p className="text-sm text-amber-300">{t('vpn:offlan.existing')} <Link className="underline" to={`/backends/${existingId}`}>{t('vpn:offlan.openExisting')}</Link></p>}
      {!tested && <p className="text-xs text-content-muted">{t('vpn:offlan.testFirst')}</p>}
      <div className="flex justify-end gap-3 pt-4 border-t border-border">
        <button type="button" onClick={onCancel} className="px-4 py-2 text-content-secondary hover:text-content-primary">{t('common:cancel')}</button>
        <button type="submit" className={BTN_PRIMARY} disabled={!tested || !name.trim() || create.isPending}>{create.isPending ? t('common:creating') : t('vpn:offlan.create')}</button>
      </div>
    </form>
  );
}
