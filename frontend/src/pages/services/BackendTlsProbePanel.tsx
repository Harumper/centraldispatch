// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 2-bis — the backend TLS probe of a service, in its Backends tab: per junction what CD MEASURED
 * (speaks TLS, chain valid for the name Traefik verifies, also answers in clear, issuer / expiry, when) and a
 * « Re-probe » action (forced, bounded, same SSRF guard). Facts only — the posture badge reads them.
 * Lot E: the facts live in each junction's row (BackendJunctionRow); this is the probe's own section (help + Re-probe),
 * then the recommendations and the strict verification, each its own section.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { serviceApi, settingsApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import type { AppSettings, Service } from '../../types/models';
import TabSection from './TabSection';
import StrictVerifyForm, { type StrictPrefill } from './StrictVerifyForm';
import PostureRecommendations from './PostureRecommendations';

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
    <div className="space-y-6" data-testid="tls-probe-panel">
      <TabSection title={t('tlsProbe.title')} help={t('tlsProbe.help')} action={
        <button type="button" onClick={() => probe.mutate()} disabled={probe.isPending} data-testid="tls-reprobe"
          className="inline-flex items-center gap-2 px-3 py-1.5 bg-surface-tertiary border border-border rounded-lg text-sm text-content-secondary hover:text-content-primary disabled:opacity-50">
          <ArrowPathIcon className={`h-4 w-4 ${probe.isPending ? 'animate-spin' : ''}`} />
          {probe.isPending ? t('tlsProbe.running') : t('tlsProbe.reprobe')}
        </button>}>
        <p className="text-xs text-content-secondary">{t('tlsProbe.factsInRows')}</p>
      </TabSection>
      <PostureRecommendations service={service} freshDays={settings?.backendProbeFreshDays} onReprobe={() => probe.mutate()}
        onFix={(value, needsAnchor) => {
          setPrefill((p) => ({ n: (p?.n ?? 0) + 1, value: { ...value, needsAnchor } }));
          setTimeout(() => document.getElementById(`strict-verify-${service.id}`)?.scrollIntoView?.({ block: 'center' }), 0);
        }} />
      <StrictVerifyForm key={prefill?.n ?? 0} service={service} onRefresh={onRefresh} prefill={prefill?.value} />
    </div>
  );
}
