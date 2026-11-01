// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T3.2 — attach an agent to a domain: one of the agents REGISTERED on the domain's backends, not revoked; an agent
 * whose perimeter lacks the domain, or still waiting for its registration on the host, is shown disabled, with why. Then
 * the existing deployment form, its names prefilled with the domain. No behaviour choice (internal hop by default).
 * Lot T7 step 1: no registered agent on the domain's backends → the enrollment, inline (DomainEnroll, current command).
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Agent, DeploymentInput } from './agentApi';
import DeploymentForm from './DeploymentForm';
import DomainEnroll from './DomainEnroll';

export interface DomainBackend { id: string; name: string }
interface Props { domain: { id: string; name: string }; backends: DomainBackend[]; agents: Agent[]; busy: boolean; onSubmit: (agentId: string, d: DeploymentInput) => void; onCancel: () => void }

const SELECT = 'w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500';

export default function DomainAttachForm({ domain, backends, agents, busy, onSubmit, onCancel }: Props) {
  const { t } = useTranslation('agent');
  const ids = new Set(backends.map((b) => b.id));
  const eligible = agents.filter((a) => !a.revokedAt && ids.has(a.backendId));
  /** Registered on its host (its client certificate issued) — a minted identity alone is still waiting. */
  const registered = (a: Agent) => !!a.agentCertExpiresAt;
  const inPerimeter = (a: Agent) => a.domains.some((d) => d.id === domain.id);
  const usable = (a: Agent) => registered(a) && inPerimeter(a);
  const [agentId, setAgentId] = useState(() => eligible.find(usable)?.id ?? '');
  const firstUsable = eligible.find(usable)?.id;
  useEffect(() => { if (!agentId && firstUsable) setAgentId(firstUsable); }, [agentId, firstUsable]); // T7: the agent just registered
  const cancel = <button type="button" onClick={onCancel} className="px-2 py-1 text-xs rounded-lg bg-surface-secondary text-content-primary" data-testid="attach-cancel">{t('perimeter.cancel')}</button>;
  if (!backends.length) return <div className="flex flex-wrap items-center gap-2 text-xs text-content-secondary" data-testid="attach-no-backend"><p className="flex-1">{t('coverage.attach.noBackend')}</p>{cancel}</div>;
  if (!eligible.some(registered)) return <DomainEnroll backends={backends} onCancel={onCancel} />; // T7 step 1
  const label = (a: Agent) => (!registered(a) ? t('coverage.enroll.pending', { name: a.name }) : inPerimeter(a) ? a.name : t('coverage.attach.outOfPerimeter', { name: a.name }));
  return (
    <div className="space-y-3" data-testid="attach-form">
      <label className="block max-w-md space-y-1 text-xs text-content-secondary">
        <span>{t('coverage.attach.agent')}</span>
        <select className={SELECT} value={agentId} onChange={(e) => setAgentId(e.target.value)} data-testid="attach-agent">
          <option value="" disabled>{t('coverage.attach.choose')}</option>
          {eligible.map((a) => <option key={a.id} value={a.id} disabled={!usable(a)}>{label(a)}</option>)}
        </select>
      </label>
      {agentId && <DeploymentForm embedded key={agentId} initialNames={[domain.name]} busy={busy} onCancel={onCancel} onSubmit={(d) => onSubmit(agentId, d)} />}
    </div>
  );
}
