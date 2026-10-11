// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend detail → Agent tab: the backend's cert agent at a glance (link to its page), or the
 * registration command when none is installed yet (nonce shown ONCE, 15 min, single use; the agent
 * makes its key on the backend).
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { agentApi, HEALTH_STYLE, type Registration } from './agentApi';

export default function AgentPanel({ backendId }: { backendId: string }) {
  const { t } = useTranslation(['agent', 'common']);
  const { data: agents } = useQuery({ queryKey: ['agents'], queryFn: agentApi.list });
  const [reg, setReg] = useState<Registration | null>(null);
  const mint = useMutation({ mutationFn: () => agentApi.register(backendId), onSuccess: setReg, onError: () => toast.error(t('agent:errors.generic')) });
  const agent = agents?.find((a) => a.backendId === backendId);
  if (!agents) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;
  return (
    <div className="space-y-4" data-testid="agent-panel">
      {agent && (
        <div className="flex flex-wrap items-center gap-3 bg-surface-tertiary/50 rounded-lg px-4 py-3">
          <span className={`text-xs px-2 py-1 rounded ${HEALTH_STYLE[agent.health]}`}>{t(`agent:health.${agent.health}`)}</span>
          <span className="text-sm text-content-primary">{agent.agentVersion ? `v${agent.agentVersion}` : t('agent:unknownVersion')}</span>
          <Link to={`/agents/${agent.id}`} className="text-sm text-primary-400 hover:text-primary-300">{t('agent:panel.open')}</Link>
        </div>
      )}
      <p className="text-sm text-content-secondary">{t(agent ? 'agent:panel.reRegister' : 'agent:panel.none')}</p>
      <button type="button" onClick={() => mint.mutate()} disabled={mint.isPending}
        className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50">
        {t(agent ? 'agent:panel.reRegisterButton' : 'agent:panel.register')}
      </button>
      {reg && (
        <div className="space-y-2" data-testid="agent-registration">
          <p className="text-xs text-content-muted">{t('agent:panel.commandHint')}</p>
          <pre className="text-xs bg-surface-tertiary rounded-lg p-3 overflow-x-auto whitespace-pre-wrap break-all font-mono text-content-primary">{reg.command}</pre>
        </div>
      )}
    </div>
  );
}
