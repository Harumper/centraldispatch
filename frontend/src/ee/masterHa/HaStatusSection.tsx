// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4c — the Master HA state (read only): on or off, per Master its edge (state, drift) and
 * replicas (container, the edge's view), its standby hosts, a rolling under way. The edge recreate is
 * the explicit gesture of lot C4 — an admin's, confirmed, never automatic.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import { haApi, replicaUp, type HaMaster } from './haApi';
import { useAuthStore } from '../../stores/authStore';
import { getApiErrorMessage } from '../../lib/apiError';
import { formatDateTime } from '../../utils/formatDate';

const pill = (ok: boolean) => clsx('text-xs px-2 py-0.5 rounded', ok ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300');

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
          {m.edge.drift && <span className="text-xs text-yellow-300 break-all" data-testid="ha-edge-drift">{t('edge.drift', { reason: m.edge.drift })}</span>}
        </div>
      )}
      <ul className="flex flex-wrap gap-2" data-testid="ha-replicas">
        {m.replicas.map((r) => <li key={r.name} className={pill(!active || replicaUp(r))}>{r.server} · {active ? (r.edge[0] ?? r.state) : r.state}</li>)}
      </ul>
      {m.standby.length > 0 && (
        <ul className="text-xs text-content-secondary space-y-1" data-testid="ha-standby">
          {m.standby.map((h) => <li key={h.id}>{t('standby.line', { name: h.name, state: t(h.revoked ? 'standby.revoked' : h.online ? 'standby.online' : 'standby.offline'), sync: h.lastSyncAt ? formatDateTime(h.lastSyncAt) : '—' })}{h.lastError && <span className="text-red-300"> — {h.lastError}</span>}</li>)}
        </ul>
      )}
      {active && isAdmin && !confirming && <button type="button" className="px-3 py-1 text-sm bg-surface-secondary text-content-primary rounded-lg" onClick={() => setConfirming(true)}>{t('edge.recreate')}</button>}
      {confirming && (
        <div role="dialog" aria-label={t('edge.recreate')} className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30 flex flex-wrap items-center gap-2" data-testid="confirm-edge-recreate">
          <span className="text-xs text-yellow-200 flex-1">{t('edge.confirmText')}</span>
          <button type="button" className="px-3 py-1 text-sm bg-red-600 text-white rounded-lg disabled:opacity-50" disabled={recreate.isPending} onClick={() => recreate.mutate()}>{t('edge.confirm')}</button>
          <button type="button" className="px-3 py-1 text-sm bg-surface-secondary text-content-primary rounded-lg" onClick={() => setConfirming(false)}>{t('cancel')}</button>
        </div>
      )}
    </div>
  );
}

export default function HaStatusSection() {
  const { t } = useTranslation('masterHa');
  const isAdmin = useAuthStore((s) => s.isAdmin());
  const { data } = useQuery({ queryKey: ['master-ha'], queryFn: haApi.status, refetchInterval: 15_000 });
  if (!data) return null;
  return (
    <section data-testid="ha-status">
      <h2 className="text-lg font-semibold text-content-primary mb-2 flex items-center gap-2"><ServerStackIcon className="h-5 w-5 text-purple-400" />{t('title')}</h2>
      <p className="text-sm text-content-secondary mb-3" data-testid="ha-active">{data.active ? t('on', { count: data.masterReplicas }) : t('off')}</p>
      {data.rolling && <p className="text-sm text-cyan-300 mb-3" role="status" data-testid="ha-rolling">{t('rolling', { master: data.rolling.master, step: data.rolling.step })}</p>}
      {!isAdmin && data.active && <p className="text-xs text-content-muted mb-3" data-testid="ha-admin-only">{t('adminOnly')}</p>}
      <div className="space-y-3">{data.masters.map((m) => <MasterHa key={m.id} m={m} active={data.active} isAdmin={isAdmin} />)}</div>
    </section>
  );
}
