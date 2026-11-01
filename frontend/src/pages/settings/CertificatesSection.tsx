// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — Certificates, one SHORT view per sub-section (`/settings/certificates/<sub>`, chosen in the
 * sidebar; it replaced lot 3's in-page anchors): Emission (ACME, hub, delegation; the DNS credentials are their own
 * sub-view, the list page /settings/certificates/dns-credentials), Engine
 * (cert-manager), the Master's TLS source (a SettingsSection marked as a sensitive operation — its preflight and explicit
 * confirmation unchanged), Monitoring (daily sweep). The machine identities (the former Consumers, Pro) are not a
 * setting: they live in the TLS page's « Machine identities » tab (lot NAV-2: the old address redirects there).
 */
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import AcmeSection from './AcmeSection';
import CertManagerSection from './certManager/CertManagerSection';
import MasterTlsPanel from './certManager/MasterTlsPanel';
import MaintenanceSection from './MaintenanceSection';
import SettingsSection from '../../components/settings/SettingsSection';


export default function CertificatesSection({ subsection }: { subsection?: string }) {
  const { t } = useTranslation(['settings', 'certificates']);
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
    // Lot IA-4b (C5): two titled blocks, each its own save — served certificates, then the backend probe
    case 'monitoring': return <div data-testid="cert-monitoring" className="space-y-6"><MaintenanceSection groups={['certs']} /><MaintenanceSection groups={['backendProbe']} /></div>;
    default: return null;
  }
}
