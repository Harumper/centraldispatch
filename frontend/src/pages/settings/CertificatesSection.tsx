// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte lot 3 — the Certificates section in sub-sections, reached by an in-page navigation (one
 * nesting level in the sidebar only): Emission (ACME, hub, delegation), Engine (cert-manager), the Master's TLS
 * source (out of « Advanced », marked as a sensitive operation — its preflight and explicit confirmation
 * unchanged), Monitoring (daily sweep), Consumers (Pro, delegation). Each sub-section is deep-linkable by hash.
 */
import { Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ExclamationTriangleIcon, KeyIcon } from '@heroicons/react/24/outline';
import AcmeSection from './AcmeSection';
import CertManagerSection from './certManager/CertManagerSection';
import MasterTlsPanel from './certManager/MasterTlsPanel';
import MaintenanceSection from './MaintenanceSection';
import { useFeatures } from '../../hooks/useFeatures';
import { eeLazy } from '../../eeModules';
import { CERT_SUBSECTIONS, certAnchor, type CertSubsection } from './certSubsections';

const CertConsumersSection = eeLazy('delegation', 'CertConsumersSection'); // lot UI-4a (Pro, DELEGATION_ENABLED)


const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });

function Block({ id, label, children }: { id: CertSubsection; label: string; children: React.ReactNode }) {
  return (
    <section id={certAnchor(id)} aria-label={label} className="scroll-mt-20 space-y-3" data-testid={certAnchor(id)}>
      <p className="text-xs uppercase tracking-wide text-content-muted">{label}</p>
      {children}
    </section>
  );
}

export default function CertificatesSection() {
  const { t } = useTranslation(['settings']);
  const features = useFeatures();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const subsections = CERT_SUBSECTIONS.filter((k) => k !== 'consumers' || features.delegation);
  const label = (k: CertSubsection) => t(`settings:certSections.${k}`);
  // A deep link `/settings/certificates#cert-masterTls` opens on its sub-section.
  useEffect(() => { if (hash) scrollTo(hash.slice(1)); }, [hash]);

  return (
    <div className="space-y-8">
      <nav aria-label={t('settings:certSections.nav')} className="md:sticky md:top-0 z-10 -mx-1 px-1 py-2 bg-surface-secondary flex flex-wrap gap-1.5" data-testid="cert-subnav">
        {subsections.map((k) => (
          <a key={k} href={`#${certAnchor(k)}`} data-testid={`cert-subnav-${k}`}
            onClick={(e) => { e.preventDefault(); navigate({ hash: certAnchor(k) }, { replace: true }); scrollTo(certAnchor(k)); }}
            className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${hash === `#${certAnchor(k)}` ? 'bg-primary-600 text-white' : 'bg-surface-tertiary text-content-secondary hover:text-content-primary'}`}>
            {label(k)}
          </a>
        ))}
      </nav>

      <Block id="emission" label={label('emission')}>
        <AcmeSection />
        {/* Lot 3: where the DNS credentials (DNS-01 emission) may come — the page itself is not moved yet (decision pending). */}
        <p className="text-sm text-content-muted flex items-center gap-2" data-testid="cert-dns-credentials">
          <KeyIcon className="h-4 w-4 flex-shrink-0" />{t('settings:certSections.dnsCredentials')}
          <Link to="/ovh" className="text-primary-400 hover:text-primary-300">{t('settings:certSections.dnsCredentialsLink')}</Link>
        </p>
      </Block>

      <Block id="engine" label={label('engine')}><CertManagerSection /></Block>

      <Block id="masterTls" label={label('masterTls')}>
        <div className="rounded-xl border border-red-500/40 bg-red-500/5 p-4 sm:p-6 space-y-4" data-testid="cert-sensitive">
          <div className="flex flex-wrap items-start gap-2">
            <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-red-500/20 text-red-300">
              <ExclamationTriangleIcon className="h-4 w-4" />{t('settings:certSections.sensitive.badge')}
            </span>
            <p className="text-sm text-content-secondary flex-1 min-w-0">{t('settings:certSections.sensitive.text')}</p>
          </div>
          <MasterTlsPanel />
        </div>
      </Block>

      <Block id="monitoring" label={label('monitoring')}><MaintenanceSection groups={['certs']} /></Block>

      {features.delegation && (
        <Block id="consumers" label={label('consumers')}><Suspense fallback={null}><CertConsumersSection /></Suspense></Block>
      )}
    </div>
  );
}
