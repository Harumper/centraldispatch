// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot IA-2b — Q2 of the Termination block, its PER-SERVICE half: how each service's traffic reaches its backend (clear,
 * encrypted, verified or not). That hop is set per SERVICE (insecureSkipVerify on the service, the protocol and the
 * strict verification on its junctions) — never per domain: READ + LINKS here (the service, the Diagnostic tab), no
 * domain-level control built over per-service data. The domain-level lever of Q2 is the cert agent (below, Pro).
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PostureBadge from '../services/PostureBadge';
import type { DomainTls } from '../../lib/tlsHouse';

export default function BackendHopQ2({ v, onOpenTab }: { v: DomainTls; onOpenTab?: (tab: 'diagnostic') => void }) {
  const { t } = useTranslation('certificates');
  const services = v.backend?.services ?? [];
  const diagnostic = onOpenTab
    ? <button type="button" onClick={() => onOpenTab('diagnostic')} className="text-xs text-link hover:text-link-hover underline" data-testid="q2-open-diagnostic">{t('house.axisA.q2Diagnostic')}</button>
    : <Link to={`/certificates/domain/${v.domain.id}?tab=diagnostic`} className="text-xs text-link hover:text-link-hover underline" data-testid="q2-open-diagnostic">{t('house.axisA.q2Diagnostic')}</Link>;
  return (
    <div className="space-y-2 rounded-lg border border-border bg-surface-tertiary/40 px-4 py-3" data-testid="q2-per-service">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-content-primary">{t('house.axisA.q2PerService')}</span>
        <span className="ml-auto">{diagnostic}</span>
      </div>
      <p className="text-xs text-content-muted">{t('house.axisA.q2PerServiceHelp')}</p>
      {services.length === 0 ? <p className="text-xs text-content-muted">{t('house.noServices')}</p> : (
        <ul className="space-y-1.5">
          {services.map(({ service, posture }) => (
            <li key={service.id} className="flex flex-wrap items-center gap-2 text-sm" data-testid="q2-service">
              <span className="min-w-[8rem] text-content-primary">{service.name}</span>
              {posture && <PostureBadge posture={posture} />}
              <Link to={`/services/${service.id}?tab=backends`} className="ml-auto text-xs text-link hover:text-link-hover" data-testid="q2-service-link">{t('house.axisA.q2Service')} →</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
