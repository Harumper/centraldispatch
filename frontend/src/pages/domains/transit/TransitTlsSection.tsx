// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Vue transit TLS, lot T2 — in the TLS home's Transit tab of a domain (maison TLS; was the domain's Certificate tab): one line per path (service × backend) from the
 * Internet to the backend, each segment typed (lib/transitPath — the view holds no rule of its own). It
 * shows the RESULT of the generated config today (V-maintenant); the axis B hole is ringed so it can be
 * prioritised. Reads the existing queries only — nothing is probed, nothing is written.
 */
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowsRightLeftIcon } from '@heroicons/react/24/outline';
import { serviceApi, traefikApi, certManagerApi } from '../../../services/api';
import { axisBGaps, transitPath } from '../../../lib/transitPath';
import type { Domain, Service, TraefikInstance } from '../../../types/models';
import { StateBadge } from '../../certificates/certBadges';
import { useFeatures } from '../../../hooks/useFeatures';
import TransitRow from './TransitRow';
import TransitLegend from './TransitLegend';

export default function TransitTlsSection({ domain }: { domain: Domain }) {
  const { t } = useTranslation('domains');
  const features = useFeatures();
  const services = useQuery<Service[]>({ queryKey: ['services'], queryFn: () => serviceApi.getServices().then((r) => r.data) });
  const instances = useQuery<TraefikInstance[]>({ queryKey: ['traefik-instances'], queryFn: () => traefikApi.getInstances().then((r) => r.data) });
  const status = useQuery({ queryKey: ['cert-manager'], queryFn: certManagerApi.getStatus });
  const inventory = useQuery({ queryKey: ['cert-inventory', {}], queryFn: () => certManagerApi.inventory() });

  const loading = services.isLoading || instances.isLoading;
  // T3: opened from the canvas / a posture badge (`…?tab=transit#transit-tls`) → brought into view once its content is there
  useEffect(() => { if (!loading && window.location.hash === '#transit-tls') document.getElementById('transit-tls')?.scrollIntoView?.({ block: 'start' }); }, [loading]);
  // T5 (Pro): the backends a cert agent runs on — sent by the API only while the agents are on
  const agentBackendIds = features.agent
    ? new Set((services.data ?? []).flatMap((s) => (s.backends ?? []).filter((j) => j.backend?.certAgent).map((j) => j.backendId)))
    : undefined;
  const result = loading ? null : transitPath(domain, services.data ?? [], instances.data ?? [], { masterTlsSource: status.data?.state?.summary?.masterTlsSource ?? null, agentBackendIds });
  const gapCount = result?.paths.reduce((n, p) => n + axisBGaps(p).length, 0) ?? 0;
  const edgeCert = inventory.data?.find((c) => c.cran.domain?.id === domain.id && c.owner.kind === 'CD') ?? inventory.data?.find((c) => c.cran.domain?.id === domain.id);

  return (
    <section id="transit-tls" className="space-y-4 scroll-mt-20" data-testid="transit-tls">
      <div>
        <h4 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('transit.title')}</h4>
        <p className="mt-1 text-xs text-content-muted">{t('transit.intro')}</p>
      </div>
      {loading && <p className="text-sm text-content-muted">{t('transit.loading')}</p>}
      {result && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={`rounded px-2 py-1 text-xs ${gapCount ? 'badge-warning' : 'badge-success'}`} data-testid="transit-gap-summary">
              {gapCount ? t('transit.gaps', { count: gapCount }) : t('transit.noGap')}
            </span>
            {edgeCert && (
              <span className="inline-flex flex-wrap items-center gap-1 text-xs text-content-secondary" data-testid="transit-edge-cert">
                {t('transit.edgeCert')} <StateBadge state={edgeCert.state} />
                {edgeCert.staging && <span className="rounded px-2 py-1 bg-yellow-500/20 text-yellow-300">{t('transit.staging')}</span>}
              </span>
            )}
            {result.handover && (
              <span className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs badge-info" data-testid="transit-handover">
                <ArrowsRightLeftIcon className="h-3 w-3" />{t('transit.handover')}
              </span>
            )}
          </div>
          {result.reason && <p className="text-sm text-content-muted" data-testid="transit-reason">{t(`transit.reason.${result.reason}`)}</p>}
          {!result.reason && result.paths.length === 0 && <p className="text-sm text-content-muted" data-testid="transit-empty">{t('transit.empty')}</p>}
          {result.paths.length > 0 && <ul className="space-y-3">{result.paths.map((p, i) => <TransitRow key={`${p.serviceId}-${i}`} path={p} />)}</ul>}
          <TransitLegend />
        </>
      )}
    </section>
  );
}
