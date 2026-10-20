// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation — user detail → the containers granted to an account (admin only, module on).
 *  - CLIENT: « Delegated containers » — what the client sees and operates (D5, unchanged).
 *  - VIEWER / OPERATOR: « Perimeter (containers) » — none checked = FULL ACCESS (said explicitly);
 *    checked = scoped to those containers (a scoped operator creates / edits / deletes / deploys
 *    there only). Never shown for an ADMIN (full access by definition; the API refuses it too).
 * Masters are not offered: the API refuses them anyway. Saving a different set revokes the
 * account's sessions, so the new perimeter applies at once.
 * Lot G (presentation only — save / dirty / toggle / setGrants untouched): a responsive grid of one card per container
 * (checked = primary border), grouped under its Master, a « N / M » counter and « All / None » (the same state; for a
 * perimeter « none » still means FULL access, said on the button).
 */
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ServerStackIcon, ExclamationTriangleIcon, GlobeAltIcon } from '@heroicons/react/24/outline';
import { traefikApi } from '../../services/api';
import { BTN_PRIMARY } from '../../lib/ui';
import { delegationApi } from './delegationApi';
import type { TraefikInstance } from '../../types/models';

type ApiError = { response?: { data?: { code?: string } } };
export type ScopableRole = 'CLIENT' | 'VIEWER' | 'OPERATOR';

export default function ScopeSection({ userId, role }: { userId: string; role: ScopableRole }) {
  const { t } = useTranslation('delegation');
  const k = role === 'CLIENT' ? 'admin' : 'scope'; // the client wording stays as it was
  const queryClient = useQueryClient();
  const { data: grants } = useQuery({ queryKey: ['delegation-grants', userId], queryFn: () => delegationApi.grants(userId) });
  const { data: instances = [] } = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], queryFn: () => traefikApi.getInstances().then((r) => r.data) });
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => { if (grants) setSelected(grants.filter((g) => g.role !== 'MASTER').map((g) => g.traefikId)); }, [grants]);
  const save = useMutation({
    mutationFn: () => delegationApi.setGrants(userId, selected),
    onSuccess: (r) => {
      toast.success(t(r.changed ? `${k}.savedRevoked` : 'admin.unchanged'));
      queryClient.invalidateQueries({ queryKey: ['delegation-grants', userId] });
    },
    onError: (e: ApiError) => toast.error(t(e.response?.data?.code === 'CANNOT_GRANT_MASTER' ? `${k}.cannotGrantMaster` : `${k}.saveFailed`)),
  });
  const candidates = instances.filter((i) => i.role !== 'MASTER');
  const legacyMasters = (grants ?? []).filter((g) => g.role === 'MASTER');
  const dirty = !!grants && (selected.length !== grants.filter((g) => g.role !== 'MASTER').length || legacyMasters.length > 0 || selected.some((id) => !grants.some((g) => g.traefikId === id)));
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  // Grouped under their Master (parentId); a container without one in its own group, last
  const groups = [...new Set(candidates.map((i) => i.parentId ?? ''))].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : 0))
    .map((pid) => ({ pid, name: instances.find((m) => m.id === pid)?.name ?? t('admin.noMaster'), items: candidates.filter((i) => (i.parentId ?? '') === pid) }));

  return (
    <div className="my-6 bg-surface-secondary rounded-xl border border-border p-6 space-y-4" data-testid={role === 'CLIENT' ? 'client-grants' : 'scope-section'}>
      <div className="flex items-center gap-2"><ServerStackIcon className="h-5 w-5 text-content-secondary" /><h3 className="text-lg font-semibold text-content-primary">{t(`${k}.title`)}</h3></div>
      <p className="text-sm text-content-secondary">{t(role === 'CLIENT' ? 'admin.intro' : role === 'OPERATOR' ? 'scope.introOperator' : 'scope.introViewer')}</p>
      {role !== 'CLIENT' && (
        <p data-testid="scope-state" className={`flex items-center gap-2 text-sm rounded-lg p-3 border ${selected.length === 0 ? 'text-success bg-success-bg border-success-border' : 'text-warning bg-warning-bg border-warning-border'}`}>
          {selected.length === 0 ? <GlobeAltIcon className="h-5 w-5 shrink-0" /> : <ServerStackIcon className="h-5 w-5 shrink-0" />}
          {selected.length === 0 ? t('scope.fullAccess') : t('scope.scopedTo', { count: selected.length })}
        </p>
      )}
      {legacyMasters.map((g) => (
        <p key={g.traefikId} role="alert" className="flex items-start gap-2 text-sm text-warning bg-warning-bg border border-warning-border rounded-lg p-3">
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />{t('admin.legacyMaster', { name: g.name })}
        </p>
      ))}
      {candidates.length === 0 ? <p className="text-sm text-content-muted">{t('admin.noCandidate')}</p> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-content-secondary" data-testid="scope-counter">{t('admin.selectedCount', { n: selected.length, total: candidates.length })}</span>
            <button type="button" className="px-2 py-1 rounded-lg border border-border-secondary text-content-secondary hover:text-content-primary hover:border-primary-500" data-testid="scope-all"
              onClick={() => setSelected(candidates.map((i) => i.id))}>{t('admin.selectAll')}</button>
            <button type="button" className="px-2 py-1 rounded-lg border border-border-secondary text-content-secondary hover:text-content-primary hover:border-primary-500" data-testid="scope-none"
              title={role === 'CLIENT' ? undefined : t('scope.noneMeansFull')} onClick={() => setSelected([])}>{t('admin.selectNone')}</button>
            {role !== 'CLIENT' && <span className="text-content-muted">{t('scope.noneMeansFull')}</span>}
          </div>
          {groups.map((g) => (
            <div key={g.pid || 'none'} className="space-y-2" data-testid="scope-group">
              <p className="text-xs font-medium text-content-muted uppercase tracking-wide">{g.name} · {g.items.filter((i) => selected.includes(i.id)).length}/{g.items.length}</p>
              <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(14rem,1fr))]">
                {g.items.map((i) => {
                  const on = selected.includes(i.id);
                  return (
                    <li key={i.id}>
                      <label className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${on ? 'border-primary-500 bg-primary-500/10' : 'border-border-secondary hover:border-primary-500/50'}`} data-checked={on || undefined}>
                        <input type="checkbox" checked={on} onChange={() => toggle(i.id)} className="mt-0.5 h-4 w-4 rounded border-border-secondary text-primary-500" />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-content-primary truncate">{i.name}</span>
                          <span className="block text-xs text-content-muted font-mono truncate">{i.containerName}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-content-muted">{t(`${k}.revokeNote`)}</p>
      <button type="button" className={BTN_PRIMARY} disabled={!dirty || save.isPending} onClick={() => save.mutate()}>{t(`${k}.save`)}</button>
    </div>
  );
}
