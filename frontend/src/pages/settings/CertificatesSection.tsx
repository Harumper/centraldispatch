// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — Certificates, one SHORT view per sub-section (`/settings/certificates/<sub>`, chosen in the
 * sidebar; it replaced lot 3's in-page anchors): Emission (ACME, hub, delegation, DNS credentials), Engine
 * (cert-manager), the Master's TLS source (marked as a sensitive operation — its preflight and explicit
 * confirmation unchanged), Monitoring (daily sweep), Consumers (Pro, delegation).
 */
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import AcmeSection from './AcmeSection';
import CertManagerSection from './certManager/CertManagerSection';
import MasterTlsPanel from './certManager/MasterTlsPanel';
import MaintenanceSection from './MaintenanceSection';
import DnsCredentialsEntry from './DnsCredentialsEntry';
import { useFeatures } from '../../hooks/useFeatures';
import { eeLazy } from '../../eeModules';

const CertConsumersSection = eeLazy('delegation', 'CertConsumersSection'); // lot UI-4a (Pro, DELEGATION_ENABLED)

export default function CertificatesSection({ subsection }: { subsection?: string }) {
  const { t } = useTranslation(['settings']);
  const features = useFeatures();
  switch (subsection) {
    case 'emission': return (
      <div className="space-y-8" data-testid="cert-emission">
        <AcmeSection />
        {/* Lot 5: the DNS credentials (DNS-01 emission) live here — entry point to their sub-page */}
        <DnsCredentialsEntry />
      </div>
    );
    case 'engine': return <div data-testid="cert-engine"><CertManagerSection /></div>;
    case 'master-tls': return (
      <div className="rounded-xl border border-red-500/40 bg-red-500/5 p-4 sm:p-6 space-y-4" data-testid="cert-sensitive">
        <div className="flex flex-wrap items-start gap-2">
          <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded badge-danger">
            <ExclamationTriangleIcon className="h-4 w-4" />{t('settings:certSections.sensitive.badge')}
          </span>
          <p className="text-sm text-content-secondary flex-1 min-w-0">{t('settings:certSections.sensitive.text')}</p>
        </div>
        <MasterTlsPanel />
      </div>
    );
    case 'monitoring': return <div data-testid="cert-monitoring"><MaintenanceSection groups={['certs', 'backendProbe']} /></div>;
    case 'consumers': return features.delegation
      ? <div data-testid="cert-consumers"><Suspense fallback={null}><CertConsumersSection /></Suspense></div> : null;
    default: return null;
  }
}
