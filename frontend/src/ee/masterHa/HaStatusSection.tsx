// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4c — the Master HA state (read only): on or off, per Master its edge (state, drift) and
 * replicas (container, the edge's view), its standby hosts, a rolling under way. Lot D3 (b): a standby host's identity
 * action (revocation) is in the TLS page's « Machine identities » — linked from here for an admin. The edge recreate is
 * the explicit gesture of lot C4 — an admin's, confirmed, never automatic.
 * Settings socle: an INTENTIONAL status in every case — loading, error (said, with a retry), inactive (the three
 * prerequisites ticked or not, the CLI command that turns it on) — never a blank page; tokens only.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/outline';
import SettingsSection from '../../components/settings/SettingsSection';
import { haApi, replicaUp, type HaMaster, type HaStatus } from './haApi';
import { useAuthStore } from '../../stores/authStore';
import { getApiErrorMessage } from '../../lib/apiError';
import { formatDateTime } from '../../utils/formatDate';
import { Link } from 'react-router-dom';
import { IDENTITIES_PATH } from '../../lib/clientNav';

const pill = (ok: boolean) => clsx('text-xs px-2 py-0.5 rounded', ok ? 'badge-success' : 'badge-danger');

function MasterHa({ m, active, isAdmin }: { m: HaMaster; active: boolean; isAdmin: boolean }) {
  const { t } = useTranslation('masterHa');
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const recreate = useMutation({
    mutationFn: () => haApi.edgeRecreate(m.id),
    onSuccess: (s) => { setConfirming(false); qc.setQueryData(['master-ha'], s); toast.success(t('edge.recreated')); },
    onError: (e) => toast.error(getApiErrorMessage(e, t('edge.failed'))),
  });
  return (
    <div className="p-4 rounded-lg bg-surface-tertiary space-y-3" data-testid="ha-master">
      <p className="font-medium text-content-primary">{m.name}</p>
      {active && (
        <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="ha-edge">
          <span className="text-content-secondary">{t('edge.title')}</span>
          <span className={pill(m.edge.state === 'running')}>{m.edge.state}</span>
          {m.edge.drift && <span className="text-xs text-warning break-all" data-testid="ha-edge-drift">{t('edge.drift', { reason: m.edge.drift })}</span>}
        </div>
      )}
      <ul className="flex flex-wrap gap-2" data-testid="ha-replicas">
        {m.replicas.map((r) => <li key={r.name} className={pill(!active || replicaUp(r))}>{r.server} · {active ? (r.edge[0] ?? r.state) : r.state}</li>)}
      </ul>
      {m.standby.length > 0 && (
        <ul className="text-xs text-content-secondary space-y-1" data-testid="ha-standby">
          {m.standby.map((h) => <li key={h.id}>{t('standby.line', { name: h.name, state: t(h.revoked ? 'standby.revoked' : h.online ? 'standby.online' : 'standby.offline'), sync: h.lastSyncAt ? formatDateTime(h.lastSyncAt) : '—' })}
            {(h.host || h.agentVersion || h.lastSeenAt) && <span className="text-content-muted" data-testid="ha-standby-facts"> · {t('standby.facts', { host: h.host ?? '—', agent: h.agentVersion ?? '—', seen: h.lastSeenAt ? formatDateTime(h.lastSeenAt) : '—' })}</span>}
            {h.lastError && <span className="text-danger"> — {h.lastError}</span>}</li>)}
          {/* D3 (b): HA = the topology (members, read only); the identity action — revocation — lives in Machine identities */}
          {isAdmin && <li><Link to={IDENTITIES_PATH} className="text-link hover:text-link-hover" data-testid="ha-standby-identities">{t('standby.manage')} →</Link></li>}
        </ul>
      )}
      {active && isAdmin && !confirming && <button type="button" className="px-3 py-1 text-sm bg-surface-secondary text-content-primary rounded-lg" onClick={() => setConfirming(true)}>{t('edge.recreate')}</button>}
      {confirming && (
        <div role="dialog" aria-label={t('edge.recreate')} className="p-3 rounded-lg bg-warning-bg border border-warning-border flex flex-wrap items-center gap-2" data-testid="confirm-edge-recreate">
          <span className="text-xs text-warning flex-1">{t('edge.confirmText')}</span>
          <button type="button" className="px-3 py-1 text-sm btn-danger rounded-lg disabled:opacity-50" disabled={recreate.isPending} onClick={() => recreate.mutate()}>{t('edge.confirm')}</button>
          <button type="button" className="px-3 py-1 text-sm bg-surface-secondary text-content-primary rounded-lg" onClick={() => setConfirming(false)}>{t('cancel')}</button>
        </div>
      )}
    </div>
  );
}

/** What HA needs (server haTopology): the Master's TLS from CD's files, at least two replicas, an edge subnet. */
function Prerequisites({ data }: { data: HaStatus }) {
  const { t } = useTranslation('masterHa');
  const items = [
    { key: 'tls', ok: data.masterTlsSource === 'CD_FILES', value: data.masterTlsSource },
    { key: 'replicas', ok: data.masterReplicas >= 2, value: String(data.masterReplicas) },
    { key: 'subnet', ok: !!data.edgeSubnet, value: data.edgeSubnet ?? '—' },
  ];
  return (
    <ul className="space-y-1.5" data-testid="ha-prereqs">
      {items.map((i) => (
        <li key={i.key} className="flex flex-wrap items-center gap-2 text-sm" data-testid={`ha-prereq-${i.key}`} data-ok={i.ok}>
          {i.ok ? <CheckCircleIcon className="h-4 w-4 text-success" aria-hidden="true" /> : <XCircleIcon className="h-4 w-4 text-content-muted" aria-hidden="true" />}
          <span className="text-content-primary">{t(`prereq.${i.key}`)}</span>
          <code className="text-xs text-content-muted">{i.value}</code>
        </li>
      ))}
    </ul>
  );
}

export default function HaStatusSection() {
  const { t } = useTranslation('masterHa');
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const { data, isLoading, isError, refetch, isFetching } = useQuery({ queryKey: ['master-ha'], queryFn: haApi.status, refetchInterval: 15_000 });
  if (isLoading) return <SettingsSection title={t('title')} testId="ha-status"><p className="text-sm text-content-muted" role="status">{t('loading')}</p></SettingsSection>;
  if (isError || !data) return (
    <SettingsSection title={t('title')} testId="ha-status">
      <p className="text-sm text-danger" role="alert" data-testid="ha-error">{t('error')}</p>
      <button type="button" onClick={() => refetch()} disabled={isFetching} className="px-3 py-1.5 text-sm rounded-lg border border-border-secondary text-content-secondary hover:text-content-primary disabled:opacity-50">{t('retry')}</button>
    </SettingsSection>
  );
  return (
    <SettingsSection title={t('title')} testId="ha-status"
      actions={<span className={`text-xs px-2 py-0.5 rounded ${data.active ? 'badge-success' : 'badge-neutral'}`} data-testid="ha-badge">{t(data.active ? 'badgeOn' : 'badgeOff')}</span>}>
      <p className="text-sm text-content-secondary" data-testid="ha-active">{data.active ? t('on', { count: data.masterReplicas }) : t('off')}</p>
      {data.rolling && <p className="text-sm text-info" role="status" data-testid="ha-rolling">{t('rolling', { master: data.rolling.master, step: data.rolling.step })} · {t('since', { date: formatDateTime(data.rolling.startedAt) })}</p>}
      {!data.active && <><p className="text-xs font-medium text-content-secondary">{t('prereq.title')}</p><Prerequisites data={data} /></>}
      {!isAdmin && data.active && <p className="text-xs text-content-muted" data-testid="ha-admin-only">{t('adminOnly')}</p>}
      <div className="space-y-3">{data.masters.map((m) => <MasterHa key={m.id} m={m} active={data.active} isAdmin={isAdmin} />)}</div>
    </SettingsSection>
  );
}
