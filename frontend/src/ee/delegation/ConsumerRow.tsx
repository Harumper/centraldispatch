// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4a — one certificate consumer: what machine, its perimeter, where the key lives (custody),
 * active / revoked, an agent's version and host, its last refused call. Edit the perimeter, rotate
 * the secret (shown once), revoke (confirmed: its live channel is cut). A Dispatcher's identity is
 * CD's own: read only. Lot IA-3a: a certificate agent is never listed here (its own section). Lot IA-3b (D2): « rotate
 * the secret » only where a secret authenticates — a DNS-01 client; a standby host authenticates by mTLS (the agent
 * channel): rotating its HTTP secret would do nothing, so it is not offered. Lot D3 (b): a standby host keeps its ONE
 * identity action here — revocation; it has no broker perimeter (« edit the perimeter » not offered), its topology is
 * read in Settings › System › HA (linked).
 */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import { certConsumersApi, type CertConsumer, type ConsumerSecret } from './delegationApi';
import { consumerKind, managed } from './consumerKind';
import { getApiErrorMessage } from '../../lib/apiError';
import { formatDateTime } from '../../utils/formatDate';
import { Link } from 'react-router-dom';
import DomainPicker from './DomainPicker';
import { subsectionPath } from '../../lib/settingsSections';

const btn = 'px-2 py-1 text-xs rounded-lg disabled:opacity-50';

export default function ConsumerRow({ c, domains, onSecret }: { c: CertConsumer; domains: Array<{ id: string; name: string }>; onSecret: (s: ConsumerSecret) => void }) {
  const { t } = useTranslation('delegation');
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string[] | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const done = (msg: string) => { toast.success(msg); qc.invalidateQueries({ queryKey: ['cert-consumers'] }); };
  const err = (e: unknown) => toast.error(getApiErrorMessage(e, t('consumers.failed')));
  const save = useMutation({ mutationFn: (ids: string[]) => certConsumersApi.setDomains(c.id, ids), onSuccess: () => { setEditing(null); done(t('consumers.perimeterSaved')); }, onError: err });
  const rotate = useMutation({ mutationFn: () => certConsumersApi.rotate(c.id), onSuccess: (s) => { onSecret(s); done(t('consumers.rotated')); }, onError: err });
  const revoke = useMutation({ mutationFn: () => certConsumersApi.revoke(c.id), onSuccess: () => { setConfirmRevoke(false); done(t('consumers.revoked')); }, onError: err });
  const revoked = !!c.revokedAt;
  const editable = !revoked && !managed(c);
  const rotatable = consumerKind(c) === 'BROKER'; // D2: a secret means something to a DNS-01 client only (mTLS otherwise)
  const standby = consumerKind(c) === 'STANDBY'; // D3 (b): revocation only — no broker perimeter
  return (
    <li className="py-3 space-y-2" data-testid="consumer-row">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-content-primary break-all">{c.name}</span>
        <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{t(`consumers.kind.${consumerKind(c)}`)}</span>
        <span className={clsx('text-xs px-2 py-0.5 rounded', c.custody === 'CENTRAL' ? 'badge-info' : 'badge-cat-purple')}>{t(`consumers.custody.${c.custody}`)}</span>
        <span className={clsx('text-xs px-2 py-0.5 rounded', revoked ? 'badge-danger' : 'badge-success')} data-testid="consumer-state">{t(revoked ? 'consumers.stateRevoked' : 'consumers.stateActive')}</span>
        {c.agentVersion && <span className="text-xs text-content-muted">{t('consumers.agent', { version: c.agentVersion, host: c.agentHost ?? '—' })}</span>}
      </div>
      {standby
        ? <p className="text-xs text-content-secondary" data-testid="consumer-standby-note">{t('consumers.standbyNote')}{' '}<Link to={subsectionPath('system', 'ha')} className="text-link hover:text-link-hover">{t('consumers.standbyHa')} →</Link></p>
        : <p className="text-xs text-content-secondary break-all">{t('consumers.perimeter')} : {c.domains.map((d) => d.name).join(', ') || '—'}</p>}
      <p className="text-xs text-content-muted">{t('consumers.lastUsed', { at: c.lastUsedAt ? formatDateTime(c.lastUsedAt) : '—' })}</p>
      {c.lastAuthFailureAt && <p className="text-xs text-danger break-all">{t('consumers.lastRefused', { at: formatDateTime(c.lastAuthFailureAt), why: c.lastAuthFailure ?? '' })}</p>}
      {managed(c) && <p className="text-xs text-content-muted">{t('consumers.managed')}</p>}
      {editing && (
        <div className="space-y-2 p-3 rounded-lg bg-surface-tertiary">
          <DomainPicker domains={domains} value={editing} onChange={setEditing} />
          <p className="text-xs text-content-muted">{t('consumers.narrowHint')}</p>
          <div className="flex gap-2">
            <button type="button" className={`${btn} bg-primary-600 text-white`} disabled={!editing.length || save.isPending} onClick={() => save.mutate(editing)}>{t('consumers.save')}</button>
            <button type="button" className={`${btn} bg-surface-secondary text-content-primary`} onClick={() => setEditing(null)}>{t('consumers.cancel')}</button>
          </div>
        </div>
      )}
      {confirmRevoke && (
        <div role="dialog" aria-label={t('consumers.revokeTitle')} className="p-3 rounded-lg bg-danger-bg border border-danger-border flex flex-wrap items-center gap-2" data-testid="confirm-revoke">
          <span className="text-xs text-danger flex-1">{t('consumers.revokeText')}</span>
          <button type="button" className={`${btn} btn-danger`} disabled={revoke.isPending} onClick={() => revoke.mutate()}>{t('consumers.revoke')}</button>
          <button type="button" className={`${btn} bg-surface-secondary text-content-primary`} onClick={() => setConfirmRevoke(false)}>{t('consumers.cancel')}</button>
        </div>
      )}
      {editable && !editing && !confirmRevoke && (
        <div className="flex flex-wrap gap-2">
          {!standby && <button type="button" className={`${btn} bg-surface-tertiary text-content-primary`} onClick={() => setEditing(c.domains.map((d) => d.id))}>{t('consumers.editPerimeter')}</button>}
          {rotatable && <button type="button" className={`${btn} bg-surface-tertiary text-content-primary`} disabled={rotate.isPending} onClick={() => rotate.mutate()}>{t('consumers.rotate')}</button>}
          <button type="button" className={`${btn} btn-danger`} onClick={() => setConfirmRevoke(true)}>{t('consumers.revoke')}</button>
        </div>
      )}
    </li>
  );
}
