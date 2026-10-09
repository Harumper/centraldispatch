// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation — user detail → the containers granted to an account (admin only, module on).
 *  - CLIENT: « Delegated containers » — what the client sees and operates (D5, unchanged).
 *  - VIEWER / OPERATOR: « Perimeter (containers) » — none checked = FULL ACCESS (said explicitly);
 *    checked = scoped to those containers (a scoped operator creates / edits / deletes / deploys
 *    there only). Never shown for an ADMIN (full access by definition; the API refuses it too).
 * Masters are not offered: the API refuses them anyway. Saving a different set revokes the
 * account's sessions, so the new perimeter applies at once.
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

  return (
    <div className="my-6 bg-surface-secondary rounded-xl border border-border p-6 space-y-4" data-testid={role === 'CLIENT' ? 'client-grants' : 'scope-section'}>
      <div className="flex items-center gap-2"><ServerStackIcon className="h-5 w-5 text-purple-300" /><h3 className="text-lg font-semibold text-content-primary">{t(`${k}.title`)}</h3></div>
      <p className="text-sm text-content-secondary">{t(role === 'CLIENT' ? 'admin.intro' : role === 'OPERATOR' ? 'scope.introOperator' : 'scope.introViewer')}</p>
      {role !== 'CLIENT' && (
        <p data-testid="scope-state" className={`flex items-center gap-2 text-sm rounded-lg p-3 border ${selected.length === 0 ? 'text-green-300 bg-green-500/10 border-green-500/30' : 'text-amber-300 bg-amber-500/10 border-amber-500/30'}`}>
          {selected.length === 0 ? <GlobeAltIcon className="h-5 w-5 shrink-0" /> : <ServerStackIcon className="h-5 w-5 shrink-0" />}
          {selected.length === 0 ? t('scope.fullAccess') : t('scope.scopedTo', { count: selected.length })}
        </p>
      )}
      {legacyMasters.map((g) => (
        <p key={g.traefikId} role="alert" className="flex items-start gap-2 text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />{t('admin.legacyMaster', { name: g.name })}
        </p>
      ))}
      {candidates.length === 0 ? <p className="text-sm text-content-muted">{t('admin.noCandidate')}</p> : (
        <ul className="space-y-2">
          {candidates.map((i) => (
            <li key={i.id}>
              <label className="flex items-center gap-3 text-sm text-content-primary cursor-pointer">
                <input type="checkbox" checked={selected.includes(i.id)} onChange={() => toggle(i.id)} className="h-4 w-4" />
                <span>{i.name}</span><span className="text-xs text-content-muted">{i.containerName}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-content-muted">{t(`${k}.revokeNote`)}</p>
      <button type="button" className={BTN_PRIMARY} disabled={!dirty || save.isPending} onClick={() => save.mutate()}>{t(`${k}.save`)}</button>
    </div>
  );
}
