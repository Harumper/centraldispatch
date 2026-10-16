// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 3 — real strict bridging of a service: the name to verify (decoupled from the host — an IP backend
 * verifies its real certificate name) and an optional trust anchor (private CA, or a pinned certificate). The probe
 * pre-fills: the names its certificate covers (suggestions) and whether the public roots fail (→ an anchor is
 * needed). The server checks the exact verification before writing it; a failure must be confirmed explicitly.
 * Brique 5-bis: verification currently SKIPPED → the save also turns skip-verify off, in the same write
 * (`skipVerifyOff`), only if the probe CONFIRMS — a failure or an unreachable backend is refused with no override.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { serviceApi, trustAnchorApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import type { Service } from '../../types/models';

const input = 'w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50';
interface Failure { target: string; reason: string }
type Refusal = { failures: Failure[]; noOverride: boolean } | { unreachable: string[] };

/** Brique 5: a recommendation pre-fills the form (name, anchor; « an anchor is needed » opens its editor) — nothing is applied before Save. */
export interface StrictPrefill { serverName: string | null; anchorId: string | null; needsAnchor?: boolean }

export default function StrictVerifyForm({ service, onRefresh, prefill }: { service: Service; onRefresh: () => void; prefill?: StrictPrefill }) {
  const { t } = useTranslation('services');
  const queryClient = useQueryClient();
  const https = (service.backends ?? []).filter((j) => j.protocol.toLowerCase() === 'https');
  const current = https.find((j) => j.verifyServerName || j.verifyAnchorId);
  const [serverName, setServerName] = useState(prefill?.serverName ?? current?.verifyServerName ?? '');
  const [anchorId, setAnchorId] = useState(prefill ? (prefill.anchorId ?? '') : (current?.verifyAnchorId ?? ''));
  const [newAnchor, setNewAnchor] = useState({ name: '', kind: 'CA' as 'CA' | 'PIN', pem: '' });
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const atomic = !!service.insecureSkipVerify; // brique 5-bis: one probe-confirmed write turns skip-verify off too
  const anchors = useQuery({ queryKey: ['trust-anchors'], queryFn: trustAnchorApi.list, enabled: https.length > 0 });

  const suggestions = [...new Set(https.flatMap((j) => j.tlsSans ?? []))].filter((n) => n && n !== serverName);
  const publicRootsFail = https.some((j) => j.tlsSpeaks && j.tlsChainValid === false && !j.verifyAnchorId);

  const save = useMutation({
    mutationFn: async ({ clear, confirm }: { clear?: boolean; confirm?: boolean }) => {
      if (clear) return serviceApi.setTlsVerification(service.id, { serverName: null, anchorId: null });
      let anchor = anchorId || null;
      if (newAnchor.pem.trim()) anchor = (await trustAnchorApi.create({ name: newAnchor.name.trim() || t('strict.anchorDefaultName'), kind: newAnchor.kind, pem: newAnchor.pem })).id;
      return serviceApi.setTlsVerification(service.id, { serverName: serverName.trim() || null, anchorId: anchor, confirm, ...(atomic ? { skipVerifyOff: true } : {}) });
    },
    onSuccess: (res: { data?: { unchecked?: string[]; skipVerifyTurnedOff?: boolean } }) => {
      setRefusal(null);
      setNewAnchor({ name: '', kind: 'CA', pem: '' });
      toast.success(t(res?.data?.skipVerifyTurnedOff ? 'strict.skipTurnedOff' : 'strict.saved'));
      if (res?.data?.unchecked?.length) toast(t('strict.unchecked', { targets: res.data.unchecked.join(', ') }), { icon: '⚠️', duration: 10_000 });
      for (const key of [['service', service.id], ['services'], ['trust-anchors']]) queryClient.invalidateQueries({ queryKey: key });
      onRefresh();
    },
    onError: (e: unknown) => {
      const body = (e as { response?: { data?: { code?: string; failures?: Failure[]; noOverride?: boolean; unreachable?: string[] } } }).response?.data;
      if (body?.code === 'STRICT_VERIFY_FAILS') setRefusal({ failures: body.failures ?? [], noOverride: !!body.noOverride });
      else if (body?.code === 'SKIP_VERIFY_OFF_UNREACHABLE') setRefusal({ unreachable: body.unreachable ?? [] });
      else toast.error(getApiErrorMessage(e, t('strict.failed')));
    },
  });

  if (https.length === 0) return null;
  return (
    <div id={`strict-verify-${service.id}`} className="space-y-3 rounded-lg border border-border p-3" data-testid="strict-verify" data-prefilled={prefill ? 'true' : undefined}>
      <div>
        <h4 className="text-sm font-semibold text-content-primary">{t('strict.title')}</h4>
        <p className="text-xs text-content-muted">{t('strict.help')}</p>
      </div>
      {atomic && <p className="text-xs badge-warning rounded px-2 py-1" data-testid="strict-atomic">{t('strict.atomicNotice')}</p>}
      {current?.verifyByAgent && <p className="text-xs badge-info rounded px-2 py-1" data-testid="strict-by-agent">{t('strict.byAgent', { name: current.verifyServerName ?? '' })}</p>}
      {publicRootsFail && <p className="text-xs text-warning" data-testid="strict-needs-anchor">{t('strict.needsAnchor')}</p>}
      <label className="block space-y-1">
        <span className="text-xs text-content-secondary">{t('strict.serverName')}</span>
        <input className={input} value={serverName} onChange={(e) => setServerName(e.target.value)} placeholder={https[0].backend?.host ?? ''} data-testid="strict-server-name" />
      </label>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-content-muted">{t('strict.fromProbe')}</span>
          {suggestions.map((n) => <button key={n} type="button" onClick={() => setServerName(n)} className="rounded px-2 py-0.5 badge-info">{n}</button>)}
        </div>
      )}
      <label className="block space-y-1">
        <span className="text-xs text-content-secondary">{t('strict.anchor')}</span>
        <select className={input} value={anchorId} onChange={(e) => setAnchorId(e.target.value)} data-testid="strict-anchor">
          <option value="">{t('strict.publicRoots')}</option>
          {(anchors.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name} — {t(`strict.kind.${a.kind}`)}</option>)}
        </select>
      </label>
      <details className="text-xs" open={prefill?.needsAnchor || undefined}>
        <summary className="cursor-pointer text-link">{t('strict.addAnchor')}</summary>
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap gap-2">
            <input className={`${input} flex-1 min-w-0`} value={newAnchor.name} onChange={(e) => setNewAnchor({ ...newAnchor, name: e.target.value })} placeholder={t('strict.anchorName')} />
            <select className={`${input} w-auto`} value={newAnchor.kind} onChange={(e) => setNewAnchor({ ...newAnchor, kind: e.target.value as 'CA' | 'PIN' })}>
              <option value="CA">{t('strict.kind.CA')}</option><option value="PIN">{t('strict.kind.PIN')}</option>
            </select>
          </div>
          <textarea className={`${input} font-mono h-28`} value={newAnchor.pem} onChange={(e) => setNewAnchor({ ...newAnchor, pem: e.target.value })} placeholder="-----BEGIN CERTIFICATE-----" data-testid="strict-pem" />
          <p className="text-content-muted">{t('strict.pemHint')}</p>
        </div>
      </details>
      {refusal && 'failures' in refusal && (
        <div className="rounded-lg border border-danger-border bg-danger-bg p-3 space-y-2" data-testid="strict-failures">
          <p className="text-sm text-danger">{t(refusal.noOverride ? 'strict.failsNoOverride' : 'strict.failsTitle')}</p>
          <ul className="text-xs text-danger list-disc pl-5">{refusal.failures.map((f) => <li key={f.target}>{f.target} : {f.reason}</li>)}</ul>
          {!refusal.noOverride && <button type="button" onClick={() => save.mutate({ confirm: true })} className="px-3 py-1.5 bg-red-600 hover:bg-red-700 rounded-lg text-white text-xs" data-testid="strict-confirm">{t('strict.applyAnyway')}</button>}
        </div>
      )}
      {refusal && 'unreachable' in refusal && (
        <p className="rounded-lg border border-warning-border bg-warning-bg p-3 text-xs text-warning" data-testid="strict-unreachable">{t('strict.unreachableNoFlip', { targets: refusal.unreachable.join(', ') })}</p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {current && !atomic && <button type="button" onClick={() => save.mutate({ clear: true })} disabled={save.isPending} className="px-3 py-1.5 text-sm text-content-secondary hover:text-content-primary">{t('strict.clear')}</button>}
        <button type="button" onClick={() => save.mutate({})} disabled={save.isPending || (!serverName.trim() && !anchorId && !newAnchor.pem.trim())}
          className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 rounded-lg text-white text-sm disabled:opacity-50" data-testid="strict-save">
          {save.isPending ? t('strict.checking') : t(atomic ? 'strict.saveAtomic' : 'strict.save')}
        </button>
      </div>
    </div>
  );
}
