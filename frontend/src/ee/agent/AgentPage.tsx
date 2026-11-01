// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Agent page (/agents/:id): version (running vs newest signed release), health, the services it
 * serves, its mode (isolated / centralized), host, perimeter and revocation. The update button
 * orders a PRECISE signed version — never « the latest » blindly — and the agent applies it only if
 * the operator of its machine allowed remote updates (--allow-remote-update).
 * Lot UI-4b: the perimeter and the deployments are edited here. Lot T6c: by an admin or an operator (a scoped one reaches
 * only its exclusive agents: the server answers 404 otherwise); any other role reads nothing (403).
 */
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ShieldCheckIcon, ArrowUpCircleIcon, NoSymbolIcon } from '@heroicons/react/24/outline';
import DetailLayout from '../../components/DetailLayout';
import { useConfirm } from '../../hooks/useConfirm';
import { formatDate, formatDateTime } from '../../utils/formatDate';
import { getApiErrorMessage } from '../../lib/apiError';
import { agentApi, updatableTo, HEALTH_STYLE, type Agent } from './agentApi';
import { useAuthStore } from '../../stores/authStore';
import AgentPerimeter from './AgentPerimeter';
import AgentDeployments from './AgentDeployments';
import AgentReRegister from './AgentReRegister';
import { IDENTITIES_PATH } from '../../lib/clientNav';

const row = 'flex flex-wrap items-center justify-between gap-2 py-3';

function Info({ agent }: { agent: Agent }) {
  const { t } = useTranslation(['agent', 'common']);
  const rows: Array<[string, React.ReactNode]> = [
    [t('agent:page.backend'), <Link key="b" to={`/backends/${agent.backend.id}`} className="text-link hover:text-link-hover">{agent.backend.name}</Link>],
    [t('agent:page.host'), agent.agentHost ?? '—'],
    [t('agent:page.platform'), agent.agentPlatform ?? '—'],
    [t('agent:page.lastSeen'), agent.lastUsedAt ? formatDateTime(agent.lastUsedAt) : t('common:never')],
    [t('agent:page.clientCert'), agent.agentCertExpiresAt ? formatDate(agent.agentCertExpiresAt) : '—'],
    [t('agent:page.revocation'), agent.revokedAt ? t('agent:page.revokedAt', { date: formatDate(agent.revokedAt) }) : t('agent:page.active')],
  ];
  return (
    <div className="bg-surface-tertiary/50 rounded-lg px-4 divide-y divide-border">
      {rows.map(([label, value]) => <div key={label} className={row}><span className="text-sm text-content-secondary">{label}</span><span className="text-sm text-content-primary text-right break-all">{value}</span></div>)}
    </div>
  );
}

function UpdateBox({ agent, refresh }: { agent: Agent; refresh: () => void }) {
  const { t } = useTranslation(['agent']);
  const { data: releases } = useQuery({ queryKey: ['agent-releases'], queryFn: agentApi.releases });
  const choices = releases ? updatableTo(agent, releases) : [];
  const [version, setVersion] = useState('');
  const target = version || choices[0] || '';
  const order = useMutation({
    mutationFn: () => agentApi.update(agent.id, target),
    onSuccess: () => { toast.success(t('agent:update.ordered', { version: target })); refresh(); },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('agent:errors.generic'))),
  });
  return (
    <div className="space-y-3" data-testid="agent-update">
      <div className={row}>
        <span className="text-sm text-content-secondary">{t('agent:update.running')}</span>
        <span className="text-sm text-content-primary">{agent.agentVersion ? `v${agent.agentVersion}` : '—'} · {t('agent:update.available')} {agent.availableVersion ? `v${agent.availableVersion}` : '—'}</span>
      </div>
      {agent.agentTargetVersion && <p className="text-xs text-info">{t('agent:update.pending', { version: agent.agentTargetVersion })}</p>}
      {agent.agentUpdateError && <p className="text-xs text-warning" data-testid="agent-update-error">{agent.agentUpdateError}</p>}
      {choices.length === 0 ? <p className="text-sm text-content-muted">{t('agent:update.upToDate')}</p> : (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label={t('agent:update.version')} value={target} onChange={(e) => setVersion(e.target.value)}
            className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary">
            {choices.map((v) => <option key={v} value={v}>v{v}</option>)}
          </select>
          <button type="button" onClick={() => order.mutate()} disabled={!target || order.isPending || !agent.online || !!agent.revokedAt}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary-700 rounded-lg hover:bg-primary-800 transition-colors text-white disabled:opacity-50">
            <ArrowUpCircleIcon className="h-4 w-4" />{t('agent:update.button', { version: target })}
          </button>
        </div>
      )}
      <p className="text-xs text-content-muted">{t('agent:update.localConsent')}</p>
    </div>
  );
}

export default function AgentPage() {
  const { t } = useTranslation(['agent', 'common']);
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const isAdmin = useAuthStore((s) => s.isOperator()); // lot T6c: may manage = admin or operator (the server judges)
  const { data: agent, isLoading } = useQuery({ queryKey: ['agent', id], queryFn: () => agentApi.get(id), refetchInterval: 10_000 });
  const refresh = () => { queryClient.invalidateQueries({ queryKey: ['agent', id] }); queryClient.invalidateQueries({ queryKey: ['agents'] }); };
  const revoke = useMutation({ mutationFn: () => agentApi.revoke(id), onSuccess: refresh, onError: () => toast.error(t('agent:errors.generic')) });
  const back = { label: t('common:back'), onClick: () => navigate(IDENTITIES_PATH) }; // lot NAV-1: back to the identities tab
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!agent) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;
  const askRevoke = async () => {
    if (await confirm({ title: t('agent:revoke.title'), message: t('agent:revoke.message'), confirmLabel: t('agent:revoke.button'), variant: 'danger' })) revoke.mutate();
  };
  return (
    <DetailLayout back={back} title={agent.name}
      icon={<div className="p-3 rounded-xl bg-cat-agent-badge"><ShieldCheckIcon className="h-7 w-7 text-cat-agent" /></div>}
      badges={<span className={`text-xs px-2 py-0.5 rounded ${HEALTH_STYLE[agent.health]}`} data-testid="agent-health">{t(`agent:health.${agent.health}`)}</span>}
      actions={isAdmin && !agent.revokedAt && (
        <button type="button" onClick={askRevoke} className="inline-flex items-center gap-2 px-4 py-2 btn-danger rounded-lg transition-colors">
          <NoSymbolIcon className="h-4 w-4" />{t('agent:revoke.button')}
        </button>
      )}>
      <div className="space-y-8">
        {!isAdmin && <p className="text-sm text-warning" data-testid="agent-restricted">{t('agent:restricted')}</p>}
        <Info agent={agent} />
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('agent:page.perimeter')}</h3>
          <AgentPerimeter agent={agent} canEdit={isAdmin} />
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('agent:custody.title')}</h3>
          {/* agents are CENTRAL only (the ISOLATED mode was removed): stated, not chosen */}
          <p className="text-sm text-content-primary" data-testid="agent-custody">{t('agent:custody.CENTRAL')}</p>
          <p className="text-xs text-content-muted">{t('agent:custody.CENTRALDesc')}</p>
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('agent:update.title')}</h3>
          {isAdmin ? <UpdateBox agent={agent} refresh={refresh} /> : <p className="text-sm text-content-primary">{agent.agentVersion ? `v${agent.agentVersion}` : '—'}</p>}
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('agent:page.services')}</h3>
          <AgentDeployments agent={agent} canEdit={isAdmin} />
        </section>
        {/* lot T4′: re-enrolling an existing agent lives here now (its backend's tab is gone) */}
        {isAdmin && !agent.revokedAt && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('agent:page.reRegister')}</h3>
            <AgentReRegister backendId={agent.backendId} />
          </section>
        )}
      </div>
    </DetailLayout>
  );
}
