// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 2-bis — the backend TLS probe of a service, in its Backends tab: per junction what CD MEASURED
 * (speaks TLS, chain valid for the name Traefik verifies, also answers in clear, issuer / expiry, when) and a
 * « Re-probe » action (forced, bounded, same SSRF guard). Facts only — the posture badge reads them.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { serviceApi, settingsApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import { junctionUrl } from '../../lib/backendDisplay';
import type { AppSettings, Service, ServiceBackend } from '../../types/models';
import StrictVerifyForm, { type StrictPrefill } from './StrictVerifyForm';
import PostureRecommendations from './PostureRecommendations';

const yesNo = (v: boolean | null | undefined) => (v === true ? 'yes' : v === false ? 'no' : 'unknown');
const FACT_CLS: Record<string, string> = { yes: 'badge-success', no: 'badge-warning', unknown: 'badge-neutral' };

function Fact({ label, value, good = true }: { label: string; value: boolean | null | undefined; good?: boolean }) {
  const { t } = useTranslation('services');
  const v = yesNo(value);
  const cls = v === 'unknown' ? FACT_CLS.unknown : (value === good ? FACT_CLS.yes : FACT_CLS.no);
  return <span className={`text-xs px-2 py-0.5 rounded ${cls}`}>{label} : {t(`tlsProbe.${v}`)}</span>;
}

function JunctionFacts({ j }: { j: ServiceBackend }) {
  const { t } = useTranslation('services');
  const day = (iso: string) => new Date(iso).toLocaleString();
  return (
    <li className="p-3 bg-surface-tertiary rounded-lg space-y-1.5" data-testid="tls-probe-junction">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-sm text-content-primary">{junctionUrl(j)}</span>
        <span className="text-xs text-content-muted">{j.tlsProbedAt ? t('tlsProbe.probedAt', { date: day(j.tlsProbedAt) }) : t('tlsProbe.never')}</span>
      </div>
      {j.tlsProbedAt && (
        <div className="flex flex-wrap gap-1.5">
          <Fact label={t('tlsProbe.speaks')} value={j.tlsSpeaks} />
          {j.tlsSpeaks && <Fact label={t('tlsProbe.chainValid', { name: j.tlsProbeName ?? '' })} value={j.tlsChainValid} />}
          <Fact label={t('tlsProbe.clear')} value={j.tlsAnswersClear} good={false} />
        </div>
      )}
      {j.tlsSpeaks && (j.tlsIssuer || j.tlsNotAfter) && (
        <p className="text-xs text-content-secondary">{t('tlsProbe.cert', { issuer: j.tlsIssuer ?? '—', date: j.tlsNotAfter ? new Date(j.tlsNotAfter).toLocaleDateString() : '—' })}{j.tlsVerifyError ? ` · ${j.tlsVerifyError}` : ''}</p>
      )}
      {j.tlsProbeError && <p className="text-xs text-warning">{t('tlsProbe.lastError', { error: j.tlsProbeError })}</p>}
    </li>
  );
}

export default function BackendTlsProbePanel({ service, onRefresh }: { service: Service; onRefresh: () => void }) {
  const { t } = useTranslation('services');
  const queryClient = useQueryClient();
  // Brique 5: a recommendation pre-fills the strict form (remounted on it) — the guarded route still decides.
  const [prefill, setPrefill] = useState<{ n: number; value: StrictPrefill } | null>(null);
  const { data: settings } = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then((r) => r.data), retry: false });
  const probe = useMutation({
    mutationFn: () => serviceApi.probeTls(service.id),
    onSuccess: () => {
      toast.success(t('tlsProbe.done'));
      queryClient.invalidateQueries({ queryKey: ['service', service.id] });
      queryClient.invalidateQueries({ queryKey: ['services'] });
      onRefresh();
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('tlsProbe.failed'))),
  });
  const junctions = service.backends ?? [];
  if (junctions.length === 0) return null;
  return (
    <div className="mt-4 pt-4 border-t border-border space-y-3" data-testid="tls-probe-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-content-muted uppercase tracking-wider">{t('tlsProbe.title')}</h3>
          <p className="text-xs text-content-muted mt-0.5">{t('tlsProbe.help')}</p>
        </div>
        <button type="button" onClick={() => probe.mutate()} disabled={probe.isPending} data-testid="tls-reprobe"
          className="inline-flex items-center gap-2 px-3 py-1.5 bg-surface-tertiary border border-border rounded-lg text-sm text-content-secondary hover:text-content-primary disabled:opacity-50">
          <ArrowPathIcon className={`h-4 w-4 ${probe.isPending ? 'animate-spin' : ''}`} />
          {probe.isPending ? t('tlsProbe.running') : t('tlsProbe.reprobe')}
        </button>
      </div>
      <PostureRecommendations service={service} freshDays={settings?.backendProbeFreshDays} onReprobe={() => probe.mutate()}
        onFix={(value, needsAnchor) => {
          setPrefill((p) => ({ n: (p?.n ?? 0) + 1, value: { ...value, needsAnchor } }));
          setTimeout(() => document.getElementById(`strict-verify-${service.id}`)?.scrollIntoView?.({ block: 'center' }), 0);
        }} />
      <ul className="space-y-2">{junctions.map((j) => <JunctionFacts key={j.id} j={j} />)}</ul>
      <StrictVerifyForm key={prefill?.n ?? 0} service={service} onRefresh={onRefresh} prefill={prefill?.value} />
    </div>
  );
}
