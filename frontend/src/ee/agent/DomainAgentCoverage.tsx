// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T1, T3.2 — in a domain's Termination tab (admin, Pro): the agent deployment(s) covering it (agent, backend, names
 * served, state) and, lot T3.2, the attachment managed HERE — attach an enrolled agent, edit or detach the deployment
 * attached to this domain (`domainId`). A legacy row (no domainId, covering by its names) stays read-only; a revoked
 * agent's row still holding the domain is said, with « delete it » (lot T3.3a, option D). No termination
 * change: the agent installs a certificate on a backend, the public TLS still ends where the section below says.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { agentApi, HEALTH_STYLE, type Agent } from './agentApi';
import { useDomainCoverage } from './useDomainCoverage';
import { useDomainAttach } from './useDomainAttach';
import DeploymentForm from './DeploymentForm';
import DomainAttachForm, { type DomainBackend } from './DomainAttachForm';
import RevokedHolders from './RevokedHolders';
import { revokedHolders } from './domainHolders';

type Mode = { kind: 'idle' } | { kind: 'attach' } | { kind: 'edit' | 'detach'; depId: string };
const BTN = 'px-2 py-1 text-xs rounded-lg';

export default function DomainAgentCoverage({ domainId, domainName, backends = [] }: { domainId: string; domainName?: string; backends?: DomainBackend[] }) {
  const { t } = useTranslation('agent');
  const covering = useDomainCoverage(domainId);
  const { data: agents = [] } = useQuery<Agent[]>({ queryKey: ['agents'], queryFn: agentApi.list });
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const { save, detach } = useDomainAttach(domainId, () => setMode({ kind: 'idle' }));
  const deploymentOf = (agentId: string, depId: string) => agents.find((a) => a.id === agentId)?.agentDeployments.find((d) => d.id === depId);
  const attachedHere = covering.some((c) => deploymentOf(c.agent.id, c.deploymentId)?.domainId === domainId);
  const held = revokedHolders(agents, domainId); // lot T3.3a: a revoked agent's row still holding the domain
  return (
    <div className="space-y-2 rounded-lg border border-border bg-surface-tertiary/50 px-4 py-3" data-testid="tls-agent-attach">
      <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-content-primary">
        <ShieldCheckIcon className="h-5 w-5 text-link" aria-hidden="true" />{t('coverage.title')}
      </div>
      <p className="text-xs text-content-muted">{t('coverage.help')}</p>
      {covering.length > 0 && (
        <ul className="space-y-2" data-testid="tls-agent-coverage">
          {covering.map((c) => {
            const d = deploymentOf(c.agent.id, c.deploymentId);
            const mine = d?.domainId === domainId;
            if (mode.kind === 'edit' && mode.depId === c.deploymentId && d) {
              return <li key={c.deploymentId}><DeploymentForm embedded deployment={d} busy={save.isPending} onCancel={() => setMode({ kind: 'idle' })} onSubmit={(input) => save.mutate({ agentId: c.agent.id, depId: d.id, d: input })} /></li>;
            }
            return (
              <li key={c.deploymentId} className="space-y-1" data-testid="tls-agent-coverage-row">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <Link to={`/agents/${c.agent.id}`} className="font-medium text-link hover:text-link-hover break-all">{c.agent.name}</Link>
                  <span className={`text-xs px-2 py-0.5 rounded ${HEALTH_STYLE[c.agent.health]}`}>{t(`health.${c.agent.health}`)}</span>
                  {c.backend && <span className="text-xs text-content-secondary">{t('coverage.backend', { name: c.backend.name })}</span>}
                  <span className="text-xs text-content-muted break-all">{c.names.join(', ')}</span>
                  <span className="text-xs text-content-muted">· {c.lastInstalledAt ? t('coverage.installed') : t('coverage.notInstalled')}</span>
                  {d && !mine && <span className="text-xs text-content-muted italic" data-testid="tls-agent-legacy">· {t('coverage.attach.legacy')}</span>}
                </div>
                {mine && mode.kind === 'idle' && (
                  <div className="flex gap-2">
                    <button type="button" className={`${BTN} bg-surface-secondary text-content-primary`} onClick={() => setMode({ kind: 'edit', depId: c.deploymentId })} data-testid="tls-agent-edit">{t('deployment.edit')}</button>
                    <button type="button" className={`${BTN} btn-danger`} onClick={() => setMode({ kind: 'detach', depId: c.deploymentId })} data-testid="tls-agent-detach">{t('coverage.attach.detach')}</button>
                  </div>
                )}
                {mode.kind === 'detach' && mode.depId === c.deploymentId && (
                  <div role="dialog" aria-label={t('coverage.attach.detach')} className="flex flex-wrap items-center gap-2" data-testid="tls-agent-detach-confirm">
                    <span className="flex-1 text-xs text-danger">{t('coverage.attach.detachText')}</span>
                    <button type="button" className={`${BTN} btn-danger`} disabled={detach.isPending} onClick={() => detach.mutate({ agentId: c.agent.id, depId: c.deploymentId })} data-testid="tls-agent-detach-yes">{t('coverage.attach.detach')}</button>
                    <button type="button" className={`${BTN} bg-surface-secondary text-content-primary`} onClick={() => setMode({ kind: 'idle' })}>{t('perimeter.cancel')}</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <RevokedHolders domainId={domainId} holders={held} />
      {!attachedHere && !held.length && mode.kind === 'idle' && (
        <button type="button" className="px-3 py-1.5 text-sm bg-primary-700 hover:bg-primary-800 text-white rounded-lg" onClick={() => setMode({ kind: 'attach' })} data-testid="tls-agent-attach-open">{t('coverage.attach.add')}</button>
      )}
      {mode.kind === 'attach' && (
        <DomainAttachForm domain={{ id: domainId, name: domainName ?? '' }} backends={backends} agents={agents} busy={save.isPending}
          onCancel={() => setMode({ kind: 'idle' })} onSubmit={(agentId, d) => save.mutate({ agentId, d })} />
      )}
    </div>
  );
}
