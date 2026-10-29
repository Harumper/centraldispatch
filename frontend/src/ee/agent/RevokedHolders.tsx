// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T3.3a (option D) — a domain still held by a deployment of a REVOKED agent: the one-deployment-per-domain unique
 * keeps it taken (409 DOMAIN_TAKEN on any new attachment) until an admin deletes that row — said here, with that ONE
 * gesture (the existing DELETE, confirmed in page). Only the AgentDeployment goes: the agent's identity (CertConsumer)
 * stays. Never offered for an active agent (that one is edited or detached in the list above).
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RevokedHolder } from './domainHolders';
import { useDomainAttach } from './useDomainAttach';

const BTN = 'px-2 py-1 text-xs rounded-lg';

export default function RevokedHolders({ domainId, holders }: { domainId: string; holders: RevokedHolder[] }) {
  const { t } = useTranslation('agent');
  const [confirm, setConfirm] = useState<string | null>(null);
  const { detach } = useDomainAttach(domainId, () => setConfirm(null), t('coverage.attach.freed'));
  if (!holders.length) return null;
  return (
    <ul className="space-y-2">
      {holders.map(({ agent, depId }) => (
        <li key={depId} className="space-y-1 rounded-lg border border-warning-border px-3 py-2" data-testid="tls-agent-revoked-holder">
          <p className="text-xs text-warning">{t('coverage.attach.held', { name: agent.name })}</p>
          {confirm !== depId
            ? <button type="button" className={`${BTN} btn-danger`} onClick={() => setConfirm(depId)} data-testid="tls-agent-free">{t('coverage.attach.free')}</button>
            : (
              <div role="dialog" aria-label={t('coverage.attach.free')} className="flex flex-wrap items-center gap-2" data-testid="tls-agent-free-confirm">
                <span className="flex-1 text-xs text-danger">{t('coverage.attach.freeText')}</span>
                <button type="button" className={`${BTN} btn-danger`} disabled={detach.isPending} onClick={() => detach.mutate({ agentId: agent.id, depId })} data-testid="tls-agent-free-yes">{t('coverage.attach.free')}</button>
                <button type="button" className={`${BTN} bg-surface-secondary text-content-primary`} onClick={() => setConfirm(null)}>{t('perimeter.cancel')}</button>
              </div>
            )}
        </li>
      ))}
    </ul>
  );
}
