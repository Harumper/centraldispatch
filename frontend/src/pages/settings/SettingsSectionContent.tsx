// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — what each section (or sub-section: one short view each) renders. The panels themselves
 * are the historical ones, unchanged; only where they appear moved.
 */
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import GeneralTab from './GeneralTab';
import CertificatesSection from './CertificatesSection';
import ContainerUpdatesSection from './ContainerUpdatesSection';
import ImportExportSection from './ImportExportSection';
import SnapshotsSection from './SnapshotsSection';
import DnsSettingsSection from './DnsSettingsSection';
import MaintenanceSection from './MaintenanceSection';
import LocalZonesSection from './LocalZonesSection';
import LocalDnsMonitoringSection from './LocalDnsMonitoringSection';
import { SettingsStack } from '../../components/settings/SettingsSection';
import TraefikImageSection from './TraefikImageSection';
import PrometheusSdSection from './PrometheusSdSection';
import KeycloakSection from './KeycloakSection';
import GlobalpingSection from './GlobalpingSection';
import MaintenanceGroupSection from './MaintenanceGroupSection';
import AccessMethodsSection from './access/AccessMethodsSection';
import RolesSection from './access/RolesSection';
import { useFeatures } from '../../hooks/useFeatures';
import { eeLazy } from '../../eeModules';
import { certSettingsPath, type SettingsSectionKey } from '../../lib/settingsSections';

// Opt-in VPN module: its code is only fetched when the server reports the feature.
const VpnSettingsSection = eeLazy('vpn', 'VpnSettingsSection');
const HaStatusSection = eeLazy('masterHa', 'HaStatusSection'); // lot UI-4c (Pro, when the edition carries Master HA)


/** System: the application and its state (ex-General), container updates, Traefik image (ex-Containers), Master HA (Pro). */
function SystemView({ subsection }: { subsection?: string }) {
  const { t } = useTranslation(['settings', 'common']);
  const features = useFeatures();
  if (subsection === 'overview') return <GeneralTab />;
  if (subsection === 'updates') return <ContainerUpdatesSection />;
  if (subsection === 'traefik-image') return <TraefikImageSection />;
  // settings socle: the HA view brings its own SettingsSection, and says its loading / error / inactive state itself
  if (subsection === 'ha' && features.masterHa) return <Suspense fallback={<p className="text-sm text-content-muted">{t('common:loading')}</p>}><HaStatusSection /></Suspense>;
  return null;
}

/** DNS & network: the Technitium server (+ its UI), then the local zones and their split-DNS surveillance. */
function DnsView({ subsection }: { subsection?: string }) {
  if (subsection === 'server') return <DnsSettingsSection />; // the Technitium UI link now sits in its Resolution section
  if (subsection === 'local-zones') return <SettingsStack><LocalZonesSection /><LocalDnsMonitoringSection /></SettingsStack>;
  return null;
}

/** Access (settings socle, lot 3): sign-in methods (read), SSO Keycloak (test + guide), emergency access, roles (read). Nothing Pro. */
function AuthView({ subsection }: { subsection?: string }) {
  if (subsection === 'methods') return <AccessMethodsSection />;
  if (subsection === 'sso') return <KeycloakSection />;
  if (subsection === 'emergency') return <MaintenanceGroupSection group="emergency" />;
  if (subsection === 'roles') return <RolesSection />;
  return null;
}

/** Monitoring (settings socle, lot 3): the core setting first — health checks; then metrics (Prometheus), external probes (Globalping). */
function MonitoringView({ subsection }: { subsection?: string }) {
  const { t } = useTranslation(['settings']);
  if (subsection === 'health') return (
    <MaintenanceGroupSection group="health" extra={
      // The certificates' surveillance stays in the TLS home (one page per subject) — only pointed at from here
      <p className="text-xs text-content-muted" data-testid="monitoring-certs-link">{t('settings:monitoringCerts.text')}{' '}
        <Link to={certSettingsPath('monitoring')} className="text-link hover:text-link-hover">{t('settings:monitoringCerts.link')}</Link></p>
    } />
  );
  if (subsection === 'metrics') return <PrometheusSdSection />;
  if (subsection === 'external') return <GlobalpingSection />;
  return null;
}

/** Data: import / export, snapshots, backups and logs. */
function DataSectionView({ subsection }: { subsection?: string }) {
  if (subsection === 'import-export') return <ImportExportSection />;
  if (subsection === 'snapshots') return <SnapshotsSection />;
  if (subsection === 'backups') return <MaintenanceSection groups={['backups', 'logs']} />;
  return null;
}

export default function SettingsSectionContent({ section, subsection }: { section: SettingsSectionKey; subsection?: string }) {
  const { t } = useTranslation(['settings', 'common']);
  const features = useFeatures();
  switch (section) {
    case 'system': return <SystemView subsection={subsection} />;
    case 'certificates': return (
      <div className="space-y-4">
        {/* The global TLS settings live here; the per-domain side stays on the TLS page — one home each, linked */}
        <p className="flex justify-end text-sm" data-testid="cert-settings-to-tls">
          <Link to="/certificates" className="text-link hover:text-link-hover">{t('settings:certificatesToTls')} →</Link>
        </p>
        <CertificatesSection subsection={subsection} />
      </div>
    );
    case 'dns': return <DnsView subsection={subsection} />;
    case 'data': return <DataSectionView subsection={subsection} />;
    case 'auth': return <AuthView subsection={subsection} />;
    case 'monitoring': return <MonitoringView subsection={subsection} />;
    // The VPN module off (or not reported yet): nothing — the deep link keeps its place until the features load.
    case 'vpn': return features.vpn ? (
      <Suspense fallback={<p className="text-sm text-content-muted">{t('common:loading')}</p>}>
        <VpnSettingsSection />
      </Suspense>
    ) : null;
  }
}
