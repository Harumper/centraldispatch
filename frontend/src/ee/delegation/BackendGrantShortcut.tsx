// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** P1 v2-c — the shortcut: one backend granted (mode, range) to every OPERATOR of a container, in one step. */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { traefikApi } from '../../services/api';
import type { Backend, TraefikInstance } from '../../types/models';
import { backendGrantsApi } from './delegationApi';
import { rowError, toInput, type GrantRow } from './backendGrantModel';
import BackendGrantRow from './BackendGrantRow';

const select = 'px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

export default function BackendGrantShortcut({ backends }: { backends: Backend[] }) {
  const { t } = useTranslation('delegation');
  const queryClient = useQueryClient();
  const { data: instances = [] } = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], queryFn: () => traefikApi.getInstances().then((r) => r.data) });
  const [traefikId, setTraefikId] = useState('');
  const [row, setRow] = useState<GrantRow | null>(null);
  const pick = (id: string) => {
    const b = backends.find((x) => x.id === id);
    setRow(b ? { backendId: b.id, name: b.name, host: b.host, hostIsName: !/^\d{1,3}(\.\d{1,3}){3}$/.test(b.host), mode: 'PORT_SCOPED', portStart: '', portEnd: '' } : null);
  };
  const go = useMutation({
    mutationFn: () => backendGrantsApi.toDelegates(traefikId, toInput(row!)),
    onSuccess: (r) => { toast.success(t('backendGrants.shortcut.done', { count: r.granted })); queryClient.invalidateQueries({ queryKey: ['backend-grants'] }); setRow(null); },
    onError: () => toast.error(t('backendGrants.saveFailed')),
  });
  return (
    <details className="pt-4 border-t border-border" data-testid="grant-shortcut">
      <summary className="cursor-pointer text-sm font-medium text-content-primary">{t('backendGrants.shortcut.title')}</summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs text-content-muted">{t('backendGrants.shortcut.intro')}</p>
        <div className="flex flex-wrap gap-2">
          <select value={traefikId} onChange={(e) => setTraefikId(e.target.value)} className={select} aria-label={t('backendGrants.shortcut.container')}>
            <option value="">{t('backendGrants.shortcut.container')}</option>
            {instances.filter((i) => i.role !== 'MASTER').map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
          <select value={row?.backendId ?? ''} onChange={(e) => pick(e.target.value)} className={select} aria-label={t('backendGrants.shortcut.backend')}>
            <option value="">{t('backendGrants.shortcut.backend')}</option>
            {backends.map((b) => <option key={b.id} value={b.id}>{b.name} — {b.host}</option>)}
          </select>
        </div>
        {row && <ul><BackendGrantRow row={row} onChange={(p) => setRow({ ...row, ...p })} onRemove={() => setRow(null)} /></ul>}
        <button type="button" className="px-4 py-2 rounded-lg border border-border-secondary text-content-primary hover:border-primary-500 disabled:opacity-50"
          disabled={!traefikId || !row || !!rowError(row) || go.isPending} onClick={() => go.mutate()}>{t('backendGrants.shortcut.submit')}</button>
      </div>
    </details>
  );
}
