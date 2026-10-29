// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T3.2 — attach an agent to a domain: one of the agents ALREADY enrolled on the domain's backends (no enrollment
 * here — lot T7), not revoked; an agent whose perimeter lacks the domain is shown disabled, with why. Then the existing
 * deployment form, its names prefilled with the domain. No behaviour choice (internal hop by default — lot passthrough).
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Agent, DeploymentInput } from './agentApi';
import DeploymentForm from './DeploymentForm';

export interface DomainBackend { id: string; name: string }
interface Props { domain: { id: string; name: string }; backends: DomainBackend[]; agents: Agent[]; busy: boolean; onSubmit: (agentId: string, d: DeploymentInput) => void; onCancel: () => void }

const SELECT = 'w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500';

export default function DomainAttachForm({ domain, backends, agents, busy, onSubmit, onCancel }: Props) {
  const { t } = useTranslation('agent');
  const ids = new Set(backends.map((b) => b.id));
  const eligible = agents.filter((a) => !a.revokedAt && ids.has(a.backendId));
  const inPerimeter = (a: Agent) => a.domains.some((d) => d.id === domain.id);
  const [agentId, setAgentId] = useState(() => eligible.find(inPerimeter)?.id ?? '');
  const cancel = <button type="button" onClick={onCancel} className="px-2 py-1 text-xs rounded-lg bg-surface-secondary text-content-primary" data-testid="attach-cancel">{t('perimeter.cancel')}</button>;
  if (!backends.length) return <div className="flex flex-wrap items-center gap-2 text-xs text-content-secondary" data-testid="attach-no-backend"><p className="flex-1">{t('coverage.attach.noBackend')}</p>{cancel}</div>;
  if (!eligible.length) {
    return (
      <div className="space-y-1 text-xs text-content-secondary" data-testid="attach-no-agent">
        <p>{t('coverage.attach.noAgent')}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">{backends.map((b) => <Link key={b.id} to={`/backends/${b.id}`} className="text-link hover:text-link-hover">{t('coverage.attach.openBackend', { name: b.name })}</Link>)}{cancel}</div>
      </div>
    );
  }
  return (
    <div className="space-y-3" data-testid="attach-form">
      <label className="block max-w-md space-y-1 text-xs text-content-secondary">
        <span>{t('coverage.attach.agent')}</span>
        <select className={SELECT} value={agentId} onChange={(e) => setAgentId(e.target.value)} data-testid="attach-agent">
          <option value="" disabled>{t('coverage.attach.choose')}</option>
          {eligible.map((a) => <option key={a.id} value={a.id} disabled={!inPerimeter(a)}>{inPerimeter(a) ? a.name : t('coverage.attach.outOfPerimeter', { name: a.name })}</option>)}
        </select>
      </label>
      {agentId && <DeploymentForm embedded key={agentId} initialNames={[domain.name]} busy={busy} onCancel={onCancel} onSubmit={(d) => onSubmit(agentId, d)} />}
    </div>
  );
}
