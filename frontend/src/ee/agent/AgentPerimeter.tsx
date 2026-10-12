// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4b — an agent's perimeter (the CD domains it may get certificates for): edited by an admin.
 * Narrowing it re-scopes at once — the deployments that fall outside are named (nothing issued nor
 * pushed for them any more).
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { agentApi, type Agent } from './agentApi';
import { domainApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import DomainPicker from '../delegation/DomainPicker';

export default function AgentPerimeter({ agent, canEdit }: { agent: Agent; canEdit: boolean }) {
  const { t } = useTranslation('agent');
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string[] | null>(null);
  const [outside, setOutside] = useState<string[] | null>(null);
  const { data: domains } = useQuery({ queryKey: ['domains', 'names'], queryFn: () => domainApi.getDomains().then((r) => (r.data as Array<{ id: string; name: string }>).map((d) => ({ id: d.id, name: d.name }))), enabled: !!editing });
  const save = useMutation({
    mutationFn: (ids: string[]) => agentApi.setDomains(agent.id, ids),
    onSuccess: (r) => { setEditing(null); setOutside(r.outOfPerimeter); toast.success(t('perimeter.saved')); qc.invalidateQueries({ queryKey: ['agent', agent.id] }); },
    onError: (e) => toast.error(getApiErrorMessage(e, t('errors.generic'))),
  });
  const names = (ids: string[]) => agent.agentDeployments.filter((d) => ids.includes(d.id)).map((d) => d.names.join(', ')).join(' · ');
  return (
    <div className="space-y-2" data-testid="agent-perimeter">
      <p className="text-sm text-content-primary break-all">{agent.domains.map((d) => d.name).join(', ') || '—'}</p>
      {outside && outside.length > 0 && <p className="text-xs text-amber-300 break-all" role="status" data-testid="perimeter-rescoped">{t('perimeter.rescoped', { count: outside.length, names: names(outside) })}</p>}
      {canEdit && !editing && !agent.revokedAt && (
        <button type="button" className="px-3 py-1 text-sm bg-surface-tertiary text-content-primary rounded-lg" onClick={() => { setOutside(null); setEditing(agent.domains.map((d) => d.id)); }}>{t('perimeter.edit')}</button>
      )}
      {editing && (
        <div className="p-3 rounded-lg bg-surface-tertiary space-y-2">
          <DomainPicker domains={domains ?? []} value={editing} onChange={setEditing} />
          <p className="text-xs text-content-muted">{t('perimeter.narrowHint')}</p>
          <div className="flex gap-2">
            <button type="button" className="px-3 py-1 text-sm bg-primary-600 text-white rounded-lg disabled:opacity-50" disabled={save.isPending} onClick={() => save.mutate(editing)}>{t('perimeter.save')}</button>
            <button type="button" className="px-3 py-1 text-sm bg-surface-secondary text-content-primary rounded-lg" onClick={() => setEditing(null)}>{t('perimeter.cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
