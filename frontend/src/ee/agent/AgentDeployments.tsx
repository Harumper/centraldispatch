// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * The services an agent serves (its deployments): installed until when, how reloaded, the last error.
 * Lot UI-4b: an admin adds, edits and deletes them (pushed to the agent at once); a deployment outside
 * a narrowed perimeter says so (nothing issued nor pushed for it any more).
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { formatDate } from '../../utils/formatDate';
import { getApiErrorMessage } from '../../lib/apiError';
import { agentApi, type Agent, type DeploymentInput } from './agentApi';
import DeploymentForm from './DeploymentForm';

export default function AgentDeployments({ agent, canEdit }: { agent: Agent; canEdit: boolean }) {
  const { t } = useTranslation(['agent', 'common']);
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const done = (msg: string) => { setEditing(null); setConfirmDelete(null); toast.success(msg); qc.invalidateQueries({ queryKey: ['agent', agent.id] }); };
  const err = (e: unknown) => toast.error(getApiErrorMessage(e, t('agent:errors.generic')));
  const save = useMutation({
    mutationFn: ({ depId, d }: { depId: string | null; d: DeploymentInput }) => (depId ? agentApi.updateDeployment(agent.id, depId, d) : agentApi.createDeployment(agent.id, d)),
    onSuccess: () => done(t('agent:deployment.saved')), onError: err,
  });
  const remove = useMutation({ mutationFn: (depId: string) => agentApi.deleteDeployment(agent.id, depId), onSuccess: () => done(t('agent:deployment.deleted')), onError: err });
  const editable = canEdit && !agent.revokedAt;
  return (
    <div className="space-y-2">
      {!agent.agentDeployments.length && <p className="text-sm text-content-muted">{t('agent:page.noDeployment')}</p>}
      <ul className="space-y-2" data-testid="agent-deployments">
        {agent.agentDeployments.map((d) => (editing === d.id
          ? <li key={d.id}><DeploymentForm deployment={d} busy={save.isPending} onCancel={() => setEditing(null)} onSubmit={(input) => save.mutate({ depId: d.id, d: input })} /></li>
          : (
            <li key={d.id} className="bg-surface-tertiary/50 rounded-lg px-4 py-3 text-sm space-y-1" data-testid="agent-deployment">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-content-primary font-medium break-all">{d.names.join(', ')}</span>
                {d.serviceId && <Link to={`/services/${d.serviceId}`} className="text-primary-400 hover:text-primary-300 text-xs">{t('agent:page.service')}</Link>}
                {d.outOfPerimeter && <span className="text-xs px-2 py-0.5 rounded bg-amber-500/20 text-amber-300" data-testid="deployment-out-of-perimeter">{t('agent:deployment.outOfPerimeter')}</span>}
              </div>
              <div className="text-xs text-content-muted break-all">{d.certPath} · {t(`agent:reload.${d.reloadKind}`)}{d.reloadTarget ? ` ${d.reloadTarget}` : ''}</div>
              <div className="text-xs text-content-secondary">{d.lastNotAfter ? t('agent:page.validUntil', { date: formatDate(d.lastNotAfter) }) : t('agent:page.notInstalled')}</div>
              {d.lastError && <div className="text-xs text-amber-300 break-all">{d.lastError}</div>}
              {editable && confirmDelete !== d.id && (
                <div className="flex gap-2 pt-1">
                  <button type="button" className="px-2 py-1 text-xs bg-surface-tertiary text-content-primary rounded-lg" onClick={() => setEditing(d.id)}>{t('agent:deployment.edit')}</button>
                  <button type="button" className="px-2 py-1 text-xs bg-red-600/80 text-white rounded-lg" onClick={() => setConfirmDelete(d.id)}>{t('agent:deployment.delete')}</button>
                </div>
              )}
              {confirmDelete === d.id && (
                <div role="dialog" aria-label={t('agent:deployment.delete')} className="flex flex-wrap items-center gap-2 pt-1" data-testid="confirm-delete-deployment">
                  <span className="text-xs text-red-200 flex-1">{t('agent:deployment.deleteText')}</span>
                  <button type="button" className="px-2 py-1 text-xs bg-red-600 text-white rounded-lg" disabled={remove.isPending} onClick={() => remove.mutate(d.id)}>{t('agent:deployment.delete')}</button>
                  <button type="button" className="px-2 py-1 text-xs bg-surface-secondary text-content-primary rounded-lg" onClick={() => setConfirmDelete(null)}>{t('agent:perimeter.cancel')}</button>
                </div>
              )}
            </li>
          )))}
      </ul>
      {editable && editing === 'new' && <DeploymentForm busy={save.isPending} onCancel={() => setEditing(null)} onSubmit={(input) => save.mutate({ depId: null, d: input })} />}
      {editable && editing === null && <button type="button" className="px-3 py-1 text-sm bg-surface-tertiary text-content-primary rounded-lg" onClick={() => setEditing('new')}>{t('agent:deployment.add')}</button>}
    </div>
  );
}
