// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS, level 2 — the four READ-ONLY blocks of a domain's TLS story, each with a « manage » link to the
 * surface that manages it today (nothing is edited here): its certificates, axis A (termination), the WAF
 * (DomainWafTab, reused as is), axis B (its services and their posture — briques 1/5).
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import type { DomainTls } from '../../lib/tlsHouse';
import { ExpiryBadge, StateBadge } from './certBadges';
import { CertPill, TerminationPill } from './tlsLook';
import DomainWafTab from '../domains/DomainWafTab';
import PostureBadge from '../services/PostureBadge';
import PostureRecoChip from '../services/PostureRecoChip';

function Block({ id, title, manage, children }: { id: string; title: string; manage?: { to: string; label: string }; children: ReactNode }) {
  return (
    <section className="bg-surface-secondary rounded-xl border border-border p-5 space-y-3 min-w-0" data-testid={`tls-block-${id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-content-primary">{title}</h3>
        {manage && <Link to={manage.to} data-testid={`tls-manage-${id}`} className="inline-flex items-center gap-1 text-xs text-link hover:text-link-hover">{manage.label}<ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" /></Link>}
      </div>
      {children}
    </section>
  );
}

export default function TlsDomainBlocks({ v }: { v: DomainTls }) {
  const { t } = useTranslation(['certificates', 'domains']);
  const d = v.domain;
  const toCertTab = `/domains/${d.id}?tab=certificate`;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Block id="cert" title={t('house.block.cert')} manage={{ to: toCertTab, label: t('house.manageDomainCert') }}>
        <div className="flex flex-wrap items-center gap-2 text-xs text-content-secondary">
          <span>{t('house.served')}</span><CertPill v={v} />
          {d.certIssuer && <span>{t('house.issuer', { issuer: d.certIssuer })}</span>}
        </div>
        {v.cert.managed.length > 0 ? (
          <ul className="space-y-1.5" data-testid="tls-managed-certs">
            {v.cert.managed.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                <Link to={`/certificates/${c.id}`} className="text-link hover:text-link-hover [overflow-wrap:anywhere]">{c.names.join(', ')}</Link>
                <ExpiryBadge cert={c} /><StateBadge state={c.state} />
              </li>
            ))}
          </ul>
        ) : <p className="text-xs text-content-muted">{t('house.noManaged')}</p>}
      </Block>

      <Block id="termination" title={t('house.block.termination')} manage={{ to: toCertTab, label: t('house.manageTermination') }}>
        <div className="flex flex-wrap items-center gap-2 text-sm"><TerminationPill v={v} /></div>
        <p className="text-xs text-content-secondary">{t(`domains:termination.${v.termination.active}Desc`)}</p>
        {v.termination.handover && <p className="text-xs text-warning">{t('house.handover', { from: t(`house.termination.${v.termination.active}`), to: t(`house.termination.${v.termination.wish}`) })}</p>}
        {v.termination.active === 'DISPATCHER' && d.dispatcherCustody && <p className="text-xs text-content-muted">{t('domains:termination.custody')} : {t(`domains:termination.${d.dispatcherCustody}`)}</p>}
      </Block>

      <section className="bg-surface-secondary rounded-xl border border-border p-5 min-w-0" data-testid="tls-block-waf">
        <DomainWafTab domain={d} />
      </section>

      <Block id="backend" title={t('house.block.backend')}>
        {v.backend.services.length === 0 ? <p className="text-xs text-content-muted">{t('house.noServices')}</p> : (
          <ul className="space-y-2" data-testid="tls-services">
            {v.backend.services.map(({ service, posture, reco }) => (
              <li key={service.id} className="flex flex-wrap items-center gap-2 text-sm" data-testid="tls-service">
                <Link to={`/services/${service.id}?tab=backends`} className="text-link hover:text-link-hover">{service.name}</Link>
                <PostureBadge posture={posture} />
                <PostureRecoChip serviceId={service.id} summary={reco} />
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-content-muted">{t('house.backendHelp')}</p>
      </Block>
    </div>
  );
}
