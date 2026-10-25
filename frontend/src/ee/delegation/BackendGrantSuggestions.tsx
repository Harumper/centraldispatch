// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * P1 v2-c finishing — « Backends used by this perimeter, not granted »: what the operator's services use (junctions, TCP /
 * UDP route URLs) without a grant, PROPOSED with a mode (FULL when exclusive to the perimeter, LOCKED when shared — the
 * admin may change it). Nothing is granted until the admin confirms: one by one or all, through the existing PUT.
 * Disabled while the list above has unsaved changes (granting reloads it).
 */
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { backendGrantsApi, type BackendGrants, type SuggestedGrant } from './delegationApi';
import { rowError, toInput, toRow, type GrantRow } from './backendGrantModel';
import BackendGrantRow from './BackendGrantRow';

const fromSuggestion = (g: SuggestedGrant): GrantRow => ({ backendId: g.backendId, name: g.name, host: g.host, hostIsName: g.hostIsName, mode: g.suggestedMode, portStart: '', portEnd: '' });

export default function BackendGrantSuggestions({ userId, current, disabled }: { userId: string; current?: BackendGrants; disabled: boolean }) {
  const { t } = useTranslation('delegation');
  const queryClient = useQueryClient();
  const { data: suggestions } = useQuery({ queryKey: ['suggested-grants', userId], queryFn: () => backendGrantsApi.suggestions(userId) });
  const [rows, setRows] = useState<GrantRow[]>([]);
  useEffect(() => { if (suggestions) setRows(suggestions.map(fromSuggestion)); }, [suggestions]);
  const grant = useMutation({
    mutationFn: (chosen: GrantRow[]) => backendGrantsApi.set(userId, {
      canCreateBackends: current!.canCreateBackends,
      grants: [...current!.grants.map((g) => toInput(toRow(g))), ...chosen.map(toInput)],
    }),
    onSuccess: (_r, chosen) => {
      toast.success(t('backendGrants.suggest.granted', { count: chosen.length }));
      queryClient.invalidateQueries({ queryKey: ['backend-grants', userId] });
      queryClient.invalidateQueries({ queryKey: ['suggested-grants', userId] });
    },
    onError: () => toast.error(t('backendGrants.saveFailed')),
  });
  if (!suggestions || !current) return null;
  const blocked = disabled || grant.isPending;
  return (
    <div className="pt-4 border-t border-border space-y-3" data-testid="grant-suggestions">
      <h4 className="text-sm font-semibold text-content-primary">{t('backendGrants.suggest.title')}</h4>
      {rows.length === 0 ? <p className="text-sm text-success" data-testid="grant-suggestions-empty">{t('backendGrants.suggest.empty')}</p> : (<>
        <p className="text-xs text-content-muted">{t('backendGrants.suggest.intro')}</p>
        {disabled && <p className="text-xs text-warning">{t('backendGrants.suggest.saveFirst')}</p>}
        <ul className="space-y-2">
          {rows.map((r, i) => {
            const exclusive = suggestions.find((g) => g.backendId === r.backendId)?.exclusive;
            return (
              <BackendGrantRow key={r.backendId} row={r} onChange={(p) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, ...p } : x)))}
                extra={<span className={`text-xs px-2 py-0.5 rounded ${exclusive ? 'badge-success' : 'badge-warning'}`} title={t(exclusive ? 'backendGrants.suggest.exclusiveHint' : 'backendGrants.suggest.sharedHint')}
                  data-testid="grant-suggestion-kind">{t(exclusive ? 'backendGrants.suggest.exclusive' : 'backendGrants.suggest.shared')}</span>}
                action={<button type="button" className="ml-auto text-sm text-link hover:text-link-hover disabled:opacity-50" disabled={blocked || !!rowError(r)}
                  onClick={() => grant.mutate([r])}>{t('backendGrants.suggest.grant')}</button>} />
            );
          })}
        </ul>
        <button type="button" className="px-4 py-2 rounded-lg border border-border-secondary text-content-primary hover:border-primary-500 disabled:opacity-50"
          disabled={blocked || rows.some((r) => rowError(r))} onClick={() => grant.mutate(rows)}>{t('backendGrants.suggest.grantAll')}</button>
      </>)}
    </div>
  );
}
