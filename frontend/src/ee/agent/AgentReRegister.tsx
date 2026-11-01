// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T4′ — re-enroll an EXISTING agent (its host rebuilt, its key lost) from its own page: the backend's registration
 * route, unchanged (nonce shown once, 15 min, single use; the agent makes its new key on the host). It lived on the
 * backend's « Certificate agent » tab, now gone; a FIRST enrollment is done from a domain's Termination tab (lot T7).
 */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { getApiErrorMessage } from '../../lib/apiError';
import { agentApi, type Registration } from './agentApi';

export default function AgentReRegister({ backendId }: { backendId: string }) {
  const { t } = useTranslation('agent');
  const [reg, setReg] = useState<Registration | null>(null);
  const mint = useMutation({ mutationFn: () => agentApi.register(backendId), onSuccess: setReg, onError: (e) => toast.error(getApiErrorMessage(e, t('agent:errors.generic'))) });
  return (
    <div className="space-y-3" data-testid="agent-reregister">
      <p className="text-sm text-content-secondary">{t('agent:panel.reRegister')}</p>
      <button type="button" onClick={() => mint.mutate()} disabled={mint.isPending}
        className="px-3 py-1 text-sm bg-surface-tertiary text-content-primary rounded-lg disabled:opacity-50">
        {t('agent:panel.reRegisterButton')}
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
