// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS « By domain » — ONE card per domain, the shared list row of Domains (DataViewListItem): the domain's name
 * (a link to its TLS view), its four facts as the existing read-only badges (served certificate, where TLS ends, WAF,
 * weakest backend posture — reused as is, nothing recomputed), the lateral stripe from those facts (lib/tlsCardLevel).
 * Lot T1: the « agent » mark next to the termination when a cert agent covers the domain (admin, Pro; derived, read-only).
 */
import { Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon } from '@heroicons/react/24/outline';
import DataViewListItem from '../../components/DataView/DataViewListItem';
import { healthClasses } from '../../lib/cardHealth';
import { tlsCardLevel } from '../../lib/tlsCardLevel';
import { tlsDomainPath } from '../../lib/tlsLinks';
import type { DomainTls } from '../../lib/tlsHouse';
import { CertPill, TerminationPill, WafPill, BackendPill } from './tlsLook';
import { AgentCoverageMark, useAgentCoverageShown } from './useAgentCoverage';

export default function TlsDomainCard({ v }: { v: DomainTls }) {
  const { t } = useTranslation('certificates');
  const navigate = useNavigate();
  const level = tlsCardLevel(v);
  const hc = healthClasses(level);
  const to = tlsDomainPath(v.domain.id);
  const recos = v.backend.services.filter((s) => s.reco).length;
  const agentShown = useAgentCoverageShown();
  return (
    <div data-testid="tls-domain-row" data-level={level}>
      <DataViewListItem onClick={() => navigate(to)} detailTo={to} title={v.domain.name} titleTo={to}
        icon={GlobeAltIcon} iconColor={hc.iconColor ?? 'text-accent'} iconBg={hc.iconBg ?? 'bg-accent-bg'} statusDot={hc.statusDot} borderColor={hc.borderColor}
        titleExtra={<span className="inline-flex flex-wrap items-center gap-1.5"><CertPill v={v} /><TerminationPill v={v} />{agentShown && <Suspense fallback={null}><AgentCoverageMark domainId={v.domain.id} /></Suspense>}<WafPill v={v} /><BackendPill v={v} /></span>}
        meta={recos > 0 ? [t('house.recos', { count: recos })] : undefined} />
    </div>
  );
}
