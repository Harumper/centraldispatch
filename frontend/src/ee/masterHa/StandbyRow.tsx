// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot R2 — one standby host in Système › HA: its state, and, for an admin, its REVOCATION (its identity revoked, its
 * agent channel cut at once — POST /api/master-ha/standby/:id/revoke), confirmed inline. It lived in the cert broker's
 * « Machine identities » section (lot D3 b), which is being removed: the standby host's one identity action is here now.
 */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { haApi, type HaStandby } from './haApi';
import { getApiErrorMessage } from '../../lib/apiError';
import { formatDateTime } from '../../utils/formatDate';

export default function StandbyRow({ h, isAdmin }: { h: HaStandby; isAdmin: boolean }) {
  const { t } = useTranslation('masterHa');
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const revoke = useMutation({
    mutationFn: () => haApi.revokeStandby(h.id),
    onSuccess: () => { setConfirming(false); toast.success(t('standby.revokedOk', { name: h.name })); qc.invalidateQueries({ queryKey: ['master-ha'] }); },
    onError: (e) => toast.error(getApiErrorMessage(e, t('standby.revokeFailed'))),
  });
  return (
    <li className="space-y-1" data-testid="ha-standby-row">
      <span>{t('standby.line', { name: h.name, state: t(h.revoked ? 'standby.revoked' : h.online ? 'standby.online' : 'standby.offline'), sync: h.lastSyncAt ? formatDateTime(h.lastSyncAt) : '—' })}</span>
      {(h.host || h.agentVersion || h.lastSeenAt) && <span className="text-content-muted" data-testid="ha-standby-facts"> · {t('standby.facts', { host: h.host ?? '—', agent: h.agentVersion ?? '—', seen: h.lastSeenAt ? formatDateTime(h.lastSeenAt) : '—' })}</span>}
      {h.lastError && <span className="text-danger"> — {h.lastError}</span>}
      {isAdmin && !h.revoked && !confirming && (
        <button type="button" className="ml-2 px-2 py-0.5 text-xs bg-surface-secondary text-content-primary rounded-lg" onClick={() => setConfirming(true)} data-testid="ha-standby-revoke">{t('standby.revoke')}</button>
      )}
      {confirming && (
        <div role="dialog" aria-label={t('standby.revoke')} className="p-2 rounded-lg bg-warning-bg border border-warning-border flex flex-wrap items-center gap-2" data-testid="confirm-standby-revoke">
          <span className="text-xs text-warning flex-1">{t('standby.revokeConfirm', { name: h.name })}</span>
          <button type="button" className="px-3 py-1 text-xs btn-danger rounded-lg disabled:opacity-50" disabled={revoke.isPending} onClick={() => revoke.mutate()}>{t('standby.revoke')}</button>
          <button type="button" className="px-3 py-1 text-xs bg-surface-secondary text-content-primary rounded-lg" onClick={() => setConfirming(false)}>{t('cancel')}</button>
        </div>
      )}
    </li>
  );
}
