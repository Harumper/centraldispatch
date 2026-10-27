// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * P1 v2-c — user detail → an OPERATOR's granted backends (its target perimeter) and its « may create backend hosts » flag
 * (admin only, module on). A scoped operator sees and uses only these, each in its mode (locked / port-scoped / full);
 * a backend whose host is a NAME (granted before the address-only rule) is flagged. « Add a backend » only stages a row:
 * « Save access » replaces the whole set (unsaved changes are marked); the proposals' « Grant » saves at once.
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { CircleStackIcon, PlusIcon } from '@heroicons/react/24/outline';
import { backendApi } from '../../services/api';
import { BTN_PRIMARY } from '../../lib/ui';
import type { Backend } from '../../types/models';
import { backendGrantsApi } from './delegationApi';
import { rowError, toInput, toRow, type GrantRow } from './backendGrantModel';
import BackendGrantRow from './BackendGrantRow';
import BackendGrantShortcut from './BackendGrantShortcut';
import BackendGrantSuggestions from './BackendGrantSuggestions';

const select = 'px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

export default function BackendGrantsSection({ userId }: { userId: string }) {
  const { t } = useTranslation('delegation');
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['backend-grants', userId], queryFn: () => backendGrantsApi.get(userId) });
  const { data: backends = [] } = useQuery<Backend[]>({ queryKey: ['backends', 'all'], queryFn: () => backendApi.list({ includeEphemeral: 'true' }).then((r) => r.data) });
  const [rows, setRows] = useState<GrantRow[]>([]);
  const [canCreate, setCanCreate] = useState(false);
  const [adding, setAdding] = useState('');
  useEffect(() => { if (data) { setRows(data.grants.map(toRow)); setCanCreate(data.canCreateBackends); } }, [data]);
  const initial = useMemo(() => JSON.stringify({ c: data?.canCreateBackends, r: data?.grants.map(toRow) }), [data]);
  const dirty = !!data && JSON.stringify({ c: canCreate, r: rows }) !== initial;
  const invalid = rows.some((r) => rowError(r));
  const save = useMutation({
    mutationFn: () => backendGrantsApi.set(userId, { canCreateBackends: canCreate, grants: rows.map(toInput) }),
    onSuccess: () => { toast.success(t('backendGrants.saved')); queryClient.invalidateQueries({ queryKey: ['backend-grants', userId] }); },
    onError: () => toast.error(t('backendGrants.saveFailed')),
  });
  const candidates = backends.filter((b) => !rows.some((r) => r.backendId === b.id));
  const add = () => {
    const b = backends.find((x) => x.id === adding);
    if (!b) return;
    setRows((rs) => [...rs, { backendId: b.id, name: b.name, host: b.host, hostIsName: !/^\d{1,3}(\.\d{1,3}){3}$/.test(b.host), mode: 'LOCKED', portStart: '', portEnd: '' }]);
    setAdding('');
  };

  return (
    <div className="my-6 bg-surface-secondary rounded-xl border border-border p-6 space-y-4" data-testid="backend-grants">
      <div className="flex items-center gap-2"><CircleStackIcon className="h-5 w-5 text-content-secondary" /><h3 className="text-lg font-semibold text-content-primary">{t('backendGrants.title')}</h3></div>
      <p className="text-sm text-content-secondary">{t('backendGrants.intro')}</p>
      <label className="flex items-start gap-3 text-sm text-content-primary">
        <input type="checkbox" checked={canCreate} onChange={(e) => setCanCreate(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-border-secondary text-primary-500" data-testid="grant-can-create" />
        <span>{t('backendGrants.canCreate')}<span className="block text-xs text-content-muted">{t('backendGrants.canCreateHint')}</span></span>
      </label>
      {rows.length === 0 ? <p className="text-sm text-content-muted">{t('backendGrants.empty')}</p> : (
        <ul className="space-y-2">
          {rows.map((r, i) => (
            <BackendGrantRow key={r.backendId} row={r} sharedWith={data?.holders?.[r.backendId] ?? 0}
              onChange={(patch) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, ...patch } : x)))}
              onRemove={() => setRows((rs) => rs.filter((_, j) => j !== i))} />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select value={adding} onChange={(e) => setAdding(e.target.value)} className={select} aria-label={t('backendGrants.addPlaceholder')} data-testid="grant-add-select">
          <option value="">{t('backendGrants.addPlaceholder')}</option>
          {candidates.map((b) => <option key={b.id} value={b.id}>{b.name} — {b.host}</option>)}
        </select>
        <button type="button" onClick={add} disabled={!adding} className="inline-flex items-center gap-1 text-sm text-link hover:text-link-hover disabled:opacity-50"><PlusIcon className="h-4 w-4" />{t('backendGrants.add')}</button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={BTN_PRIMARY} disabled={!dirty || invalid || save.isPending} onClick={() => save.mutate()}>{t('backendGrants.save')}</button>
        {dirty && <span className="text-sm text-warning" data-testid="grant-unsaved">{t('backendGrants.unsaved')}</span>}
      </div>
      <BackendGrantSuggestions userId={userId} current={data} disabled={dirty} />
      <BackendGrantShortcut backends={backends} />
    </div>
  );
}
