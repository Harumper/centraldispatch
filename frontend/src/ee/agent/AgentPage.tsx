// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Agent page (/agents/:id): version (running vs newest signed release), health, the services it
 * serves, its mode (isolated / centralized), host, perimeter and revocation. The update button
 * orders a PRECISE signed version — never « the latest » blindly — and the agent applies it only if
 * the operator of its machine allowed remote updates (--allow-remote-update).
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
import { agentApi, updatableTo, HEALTH_STYLE, type Agent, type Custody } from './agentApi';

const row = 'flex flex-wrap items-center justify-between gap-2 py-3';

function Info({ agent }: { agent: Agent }) {
  const { t } = useTranslation(['agent', 'common']);
  const rows: Array<[string, React.ReactNode]> = [
    [t('agent:page.backend'), <Link key="b" to={`/backends/${agent.backend.id}`} className="text-primary-400 hover:text-primary-300">{agent.backend.name}</Link>],
    [t('agent:page.host'), agent.agentHost ?? '—'],
    [t('agent:page.platform'), agent.agentPlatform ?? '—'],
    [t('agent:page.lastSeen'), agent.lastUsedAt ? formatDateTime(agent.lastUsedAt) : t('common:never')],
    [t('agent:page.clientCert'), agent.agentCertExpiresAt ? formatDate(agent.agentCertExpiresAt) : '—'],
    [t('agent:page.perimeter'), agent.domains.map((d) => d.name).join(', ') || '—'],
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
      {agent.agentTargetVersion && <p className="text-xs text-cyan-300">{t('agent:update.pending', { version: agent.agentTargetVersion })}</p>}
      {agent.agentUpdateError && <p className="text-xs text-amber-300" data-testid="agent-update-error">{agent.agentUpdateError}</p>}
      {choices.length === 0 ? <p className="text-sm text-content-muted">{t('agent:update.upToDate')}</p> : (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label={t('agent:update.version')} value={target} onChange={(e) => setVersion(e.target.value)}
            className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary">
            {choices.map((v) => <option key={v} value={v}>v{v}</option>)}
          </select>
          <button type="button" onClick={() => order.mutate()} disabled={!target || order.isPending || !agent.online || !!agent.revokedAt}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50">
            <ArrowUpCircleIcon className="h-4 w-4" />{t('agent:update.button', { version: target })}
          </button>
        </div>
      )}
      <p className="text-xs text-content-muted">{t('agent:update.localConsent')}</p>
    </div>
  );
}

function Deployments({ agent }: { agent: Agent }) {
  const { t } = useTranslation(['agent', 'common']);
  if (!agent.agentDeployments.length) return <p className="text-sm text-content-muted">{t('agent:page.noDeployment')}</p>;
  return (
    <ul className="space-y-2" data-testid="agent-deployments">
      {agent.agentDeployments.map((d) => (
        <li key={d.id} className="bg-surface-tertiary/50 rounded-lg px-4 py-3 text-sm space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-content-primary font-medium">{d.names.join(', ')}</span>
            {d.serviceId && <Link to={`/services/${d.serviceId}`} className="text-primary-400 hover:text-primary-300 text-xs">{t('agent:page.service')}</Link>}
          </div>
          <div className="text-xs text-content-muted break-all">{d.certPath} · {t(`agent:reload.${d.reloadKind}`)}{d.reloadTarget ? ` ${d.reloadTarget}` : ''}</div>
          <div className="text-xs text-content-secondary">{d.lastNotAfter ? t('agent:page.validUntil', { date: formatDate(d.lastNotAfter) }) : t('agent:page.notInstalled')}</div>
          {d.lastError && <div className="text-xs text-amber-300">{d.lastError}</div>}
        </li>
      ))}
    </ul>
  );
}

export default function AgentPage() {
  const { t } = useTranslation(['agent', 'common']);
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const { data: agent, isLoading } = useQuery({ queryKey: ['agent', id], queryFn: () => agentApi.get(id), refetchInterval: 10_000 });
  const refresh = () => { queryClient.invalidateQueries({ queryKey: ['agent', id] }); queryClient.invalidateQueries({ queryKey: ['agents'] }); };
  const custody = useMutation({ mutationFn: (c: Custody) => agentApi.setCustody(id, c), onSuccess: refresh, onError: () => toast.error(t('agent:errors.generic')) });
  const revoke = useMutation({ mutationFn: () => agentApi.revoke(id), onSuccess: refresh, onError: () => toast.error(t('agent:errors.generic')) });
  const back = { label: t('common:back'), onClick: () => navigate(agent ? `/backends/${agent.backend.id}` : '/backends') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!agent) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;
  const askRevoke = async () => {
    if (await confirm({ title: t('agent:revoke.title'), message: t('agent:revoke.message'), confirmLabel: t('agent:revoke.button'), variant: 'danger' })) revoke.mutate();
  };
  return (
    <DetailLayout back={back} title={agent.name}
      icon={<div className="p-3 rounded-xl bg-primary-500/20"><ShieldCheckIcon className="h-7 w-7 text-primary-400" /></div>}
      badges={<span className={`text-xs px-2 py-0.5 rounded ${HEALTH_STYLE[agent.health]}`} data-testid="agent-health">{t(`agent:health.${agent.health}`)}</span>}
      actions={!agent.revokedAt && (
        <button type="button" onClick={askRevoke} className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 rounded-lg hover:bg-red-700 transition-colors text-white">
          <NoSymbolIcon className="h-4 w-4" />{t('agent:revoke.button')}
        </button>
      )}>
      <div className="space-y-8">
        <Info agent={agent} />
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('agent:custody.title')}</h3>
          <select aria-label={t('agent:custody.title')} value={agent.custody} disabled={!!agent.revokedAt || custody.isPending} onChange={(e) => custody.mutate(e.target.value as Custody)}
            className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary">
            <option value="ISOLATED">{t('agent:custody.ISOLATED')}</option>
            <option value="CENTRAL">{t('agent:custody.CENTRAL')}</option>
          </select>
          <p className="text-xs text-content-muted">{t(`agent:custody.${agent.custody}Desc`)}</p>
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('agent:update.title')}</h3>
          <UpdateBox agent={agent} refresh={refresh} />
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('agent:page.services')}</h3>
          <Deployments agent={agent} />
        </section>
      </div>
    </DetailLayout>
  );
}
