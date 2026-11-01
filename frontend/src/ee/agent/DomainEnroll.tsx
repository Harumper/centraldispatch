// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T7 step 1 — enroll a cert agent FROM the domain (Q2 of the Termination block) when no agent is registered on its
 * backends: the CURRENT command (the backend's registration route, unchanged: nonce shown once, 15 min, single use —
 * `sudo cd-agent register --url --ca --token`). The identity is the BACKEND's (one per backend, reused by every domain it
 * serves), never a domain's. Several backends: choose which. Once the agent has registered on its host, the agents list
 * (polled here) shows it and the domain offers the attachment (lot T3.2). Admin only. The one-liner install is step 2.
 */
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../stores/authStore';
import { formatDateTime } from '../../utils/formatDate';
import { agentApi, type Registration } from './agentApi';
import type { DomainBackend } from './DomainAttachForm';

const SELECT = 'w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500';

export default function DomainEnroll({ backends, onCancel }: { backends: DomainBackend[]; onCancel: () => void }) {
  const { t } = useTranslation('agent');
  const isAdmin = useAuthStore((s) => s.isOperator()); // lot T6c: admin or operator (the server applies the 1:1 rule)
  const [backendId, setBackendId] = useState(backends.length === 1 ? backends[0].id : '');
  const [reg, setReg] = useState<Registration | null>(null);
  // while a command is out, watch the agents: the registered one appears and the domain offers the attachment
  useQuery({ queryKey: ['agents'], queryFn: agentApi.list, refetchInterval: 5_000, enabled: !!reg });
  const mint = useMutation({ mutationFn: (id: string) => agentApi.register(id), onSuccess: setReg, onError: () => toast.error(t('errors.generic')) });
  const cancel = <button type="button" onClick={onCancel} className="px-2 py-1 text-xs rounded-lg bg-surface-secondary text-content-primary" data-testid="attach-cancel">{t('perimeter.cancel')}</button>;
  if (!isAdmin) return <div className="flex flex-wrap items-center gap-2 text-xs text-warning" data-testid="enroll-restricted"><p className="flex-1">{t('coverage.enroll.restricted')}</p>{cancel}</div>;
  const name = backends.find((b) => b.id === backendId)?.name ?? '';
  return (
    <div className="space-y-3 text-xs" data-testid="attach-enroll">
      <p className="text-sm text-content-primary">{t('coverage.enroll.title')}</p>
      {backends.length > 1 && (
        <label className="block max-w-md space-y-1 text-content-secondary">
          <span>{t('coverage.enroll.backend')}</span>
          <select className={SELECT} value={backendId} onChange={(e) => { setBackendId(e.target.value); setReg(null); }} data-testid="enroll-backend">
            <option value="" disabled>{t('coverage.enroll.chooseBackend')}</option>
            {backends.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
      )}
      {!reg ? (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={!backendId || mint.isPending} onClick={() => mint.mutate(backendId)} className="px-3 py-1.5 text-sm bg-primary-700 hover:bg-primary-800 text-white rounded-lg disabled:opacity-50" data-testid="enroll-generate">{t('coverage.enroll.generate')}</button>
          {cancel}
        </div>
      ) : (
        <div className="space-y-2" data-testid="enroll-command">
          <p className="text-content-muted">{t('coverage.enroll.hint', { name, at: formatDateTime(reg.expiresAt) })}</p>
          <pre className="bg-surface-tertiary rounded-lg p-3 overflow-x-auto whitespace-pre-wrap break-all font-mono text-content-primary" data-testid="enroll-command-text">{reg.command}</pre>
          <div className="flex flex-wrap items-center gap-2"><span className="flex-1 text-content-secondary" data-testid="enroll-waiting">{t('coverage.enroll.waiting')}</span>{cancel}</div>
        </div>
      )}
    </div>
  );
}
