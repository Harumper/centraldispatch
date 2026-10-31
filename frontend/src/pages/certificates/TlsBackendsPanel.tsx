// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS — the posture of a domain's hop to the backend, per service (lot IA-1b: in the Diagnostic tab, below the
 * Transit graph), CONSULT + links: its posture badge (brique 1) and recommendation chip (brique 5), and the TWO places that
 * set that hop's verification (E1, E2): the service's Backends tab (strict verification, probe) and its General tab
 * (« skip verification », insecureSkipVerify).
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { DomainTls } from '../../lib/tlsHouse';
import PostureBadge from '../services/PostureBadge';
import PostureRecoChip from '../services/PostureRecoChip';

export default function TlsBackendsPanel({ v }: { v: DomainTls }) {
  const { t } = useTranslation('certificates');
  return (
    <div className="space-y-3" data-testid="tls-block-backend">
      <p className="text-xs text-content-muted">{t('house.backendHelp')}</p>
      {v.backend.services.length === 0 ? <p className="text-sm text-content-muted">{t('house.noServices')}</p> : (
        <ul className="divide-y divide-border/50" data-testid="tls-services">
          {v.backend.services.map(({ service, posture, reco }) => (
            <li key={service.id} className="flex flex-wrap items-center gap-2 py-2 text-sm" data-testid="tls-service">
              <Link to={`/services/${service.id}?tab=backends`} className="text-link hover:text-link-hover min-w-[10rem]">{service.name}</Link>
              <PostureBadge posture={posture} />
              <PostureRecoChip serviceId={service.id} summary={reco} />
              <span className="ml-auto flex flex-wrap gap-x-3 text-xs">
                <Link to={`/services/${service.id}?tab=backends`} className="text-link hover:text-link-hover" data-testid="tls-service-strict">{t('house.diagnostic.strict')}</Link>
                <Link to={`/services/${service.id}?tab=general`} className="text-link hover:text-link-hover" data-testid="tls-service-skip">{t('house.diagnostic.skip')}</Link>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
