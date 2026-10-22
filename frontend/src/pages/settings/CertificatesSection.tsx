// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — Certificates, one SHORT view per sub-section (`/settings/certificates/<sub>`, chosen in the
 * sidebar; it replaced lot 3's in-page anchors): Emission (ACME, hub, delegation; the DNS credentials are their own
 * sub-view, the list page /settings/certificates/dns-credentials), Engine
 * (cert-manager), the Master's TLS source (a SettingsSection marked as a sensitive operation — its preflight and explicit
 * confirmation unchanged), Monitoring (daily sweep), Consumers (Pro, delegation).
 */
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import AcmeSection from './AcmeSection';
import CertManagerSection from './certManager/CertManagerSection';
import MasterTlsPanel from './certManager/MasterTlsPanel';
import MaintenanceSection from './MaintenanceSection';
import SettingsSection from '../../components/settings/SettingsSection';
import { useFeatures } from '../../hooks/useFeatures';
import { eeLazy } from '../../eeModules';

const CertConsumersSection = eeLazy('delegation', 'CertConsumersSection'); // lot UI-4a (Pro, DELEGATION_ENABLED)

export default function CertificatesSection({ subsection }: { subsection?: string }) {
  const { t } = useTranslation(['settings', 'certificates']);
  const features = useFeatures();
  switch (subsection) {
    case 'emission': return <div data-testid="cert-emission"><AcmeSection /></div>;
    case 'engine': return <div data-testid="cert-engine"><CertManagerSection /></div>;
    case 'master-tls': return (
      <SettingsSection title={t('certificates:master.title')} testId="cert-sensitive"
        actions={<span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded badge-danger border border-danger-border">
          <ExclamationTriangleIcon className="h-4 w-4" />{t('settings:certSections.sensitive.badge')}
        </span>}>
        <p className="rounded-lg border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger">{t('settings:certSections.sensitive.text')}</p>
        <MasterTlsPanel />
      </SettingsSection>
    );
    case 'monitoring': return <div data-testid="cert-monitoring"><MaintenanceSection groups={['certs', 'backendProbe']} /></div>;
    case 'consumers': return features.delegation
      ? <div data-testid="cert-consumers"><Suspense fallback={null}><CertConsumersSection /></Suspense></div> : null;
    default: return null;
  }
}
