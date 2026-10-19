// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Vue transit TLS — in the TLS home's Transit tab of a domain: ONE connected flow from the Internet to the backends
 * (TransitFlow, React Flow read only), the shared prefix drawn once then a fan-out, each segment an edge coloured by
 * its state with its padlock (lib/transitPath computes every state — the view holds no rule of its own; lib/
 * transitGraph only folds the paths into a tree). It shows the RESULT of the generated config today; the axis B hole
 * is ringed. Reads the existing queries only — nothing is probed, nothing is written.
 */
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowsRightLeftIcon } from '@heroicons/react/24/outline';
import { serviceApi, traefikApi, certManagerApi } from '../../../services/api';
import { axisBGaps, transitPath } from '../../../lib/transitPath';
import { transitGraph } from '../../../lib/transitGraph';
import type { Domain, Service, TraefikInstance } from '../../../types/models';
import { CertStateCell } from '../../certificates/certBadges';
import { useCertRedundancy } from '../../certificates/useCertRedundancy';
import { useFeatures } from '../../../hooks/useFeatures';
import TransitFlow from './TransitFlow';
import TransitLegend from './TransitLegend';

export default function TransitTlsSection({ domain }: { domain: Domain }) {
  const { t } = useTranslation('domains');
  const features = useFeatures();
  const redundancy = useCertRedundancy();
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
  const graph = result ? transitGraph(result) : null;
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
                {t('transit.edgeCert')} <CertStateCell cert={edgeCert} redundant={redundancy.byId.get(edgeCert.id)} />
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
          {graph && graph.nodes.length > 0 && <TransitFlow graph={graph} showAgent={!!features.agent} />}
          {graph && graph.wafBypassed.length > 0 && <p className="text-xs text-warning" data-testid="transit-waf-bypassed">{t('transit.wafBypassedFor', { services: graph.wafBypassed.join(', ') })}</p>}
          {graph && graph.listed.length > 0 && (
            <ul className="space-y-1 text-xs" data-testid="transit-listed">
              {graph.listed.map((p, i) => (
                <li key={`${p.serviceId}-${i}`} className="flex flex-wrap gap-1.5" data-testid="transit-listed-path">
                  <span className="text-content-primary">{p.serviceName}</span><span className="text-content-muted">· {p.routeType}</span>
                  <span className={p.unsupported === 'noBackend' ? 'text-warning' : 'text-content-muted'} data-testid="transit-unsupported">{t(`transit.unsupported.${p.unsupported}`)}</span>
                </li>
              ))}
            </ul>
          )}
          <TransitLegend />
        </>
      )}
    </section>
  );
}
