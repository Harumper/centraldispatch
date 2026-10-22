// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — what each section (or sub-section: one short view each) renders. The panels themselves
 * are the historical ones, unchanged; only where they appear moved.
 */
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { UsersIcon } from '@heroicons/react/24/outline';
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
import { useFeatures } from '../../hooks/useFeatures';
import { eeLazy } from '../../eeModules';
import type { SettingsSectionKey } from '../../lib/settingsSections';

// Opt-in VPN module: its code is only fetched when the server reports the feature.
const VpnSettingsSection = eeLazy('vpn', 'VpnSettingsSection');
const HaStatusSection = eeLazy('masterHa', 'HaStatusSection'); // lot UI-4c (Pro, when the edition carries Master HA)

const STACK = 'space-y-10 divide-y divide-border [&>*:not(:first-child)]:pt-10';
/** A view not on the settings socle yet: the page card it always had (the socle's views bring their own SettingsSections). */
const Card = ({ children }: { children: ReactNode }) => <div className="bg-surface-secondary rounded-xl border border-border p-5 sm:p-8" data-testid="settings-legacy-card">{children}</div>;

/** System: the application and its state (ex-General), container updates, Traefik image (ex-Containers), Master HA (Pro). */
function SystemView({ subsection }: { subsection?: string }) {
  const features = useFeatures();
  if (subsection === 'overview') return <GeneralTab />;
  if (subsection === 'updates') return <Card><ContainerUpdatesSection /></Card>;
  if (subsection === 'traefik-image') return <Card><TraefikImageSection /></Card>;
  if (subsection === 'ha' && features.masterHa) return <Card><Suspense fallback={null}><HaStatusSection /></Suspense></Card>;
  return null;
}

/** DNS & network: the Technitium server (+ its UI), then the local zones and their split-DNS surveillance. */
function DnsView({ subsection }: { subsection?: string }) {
  if (subsection === 'server') return <DnsSettingsSection />; // the Technitium UI link now sits in its Resolution section
  if (subsection === 'local-zones') return <SettingsStack><LocalZonesSection /><LocalDnsMonitoringSection /></SettingsStack>;
  return null;
}

/** Data: import / export, snapshots, backups and logs. */
function DataSectionView({ subsection }: { subsection?: string }) {
  if (subsection === 'import-export') return <Card><ImportExportSection /></Card>;
  if (subsection === 'snapshots') return <Card><SnapshotsSection /></Card>;
  if (subsection === 'backups') return <Card><MaintenanceSection groups={['backups', 'logs']} /></Card>;
  return null;
}

export default function SettingsSectionContent({ section, subsection }: { section: SettingsSectionKey; subsection?: string }) {
  const { t } = useTranslation(['settings', 'common']);
  const features = useFeatures();
  switch (section) {
    case 'system': return <SystemView subsection={subsection} />;
    case 'certificates': return <Card><CertificatesSection subsection={subsection} /></Card>;
    case 'dns': return <DnsView subsection={subsection} />;
    case 'data': return <DataSectionView subsection={subsection} />;
    case 'auth': return (
      <Card><div className={STACK}>
        {/* Settings refonte: the accounts themselves stay in the main navigation (Users) — cross-link */}
        <p className="text-sm text-content-muted flex flex-wrap items-center gap-2" data-testid="access-users-link">
          <UsersIcon className="h-4 w-4 flex-shrink-0" />{t('settings:access.usersHint')}
          <Link to="/users" className="text-link hover:text-link-hover">{t('settings:access.usersLink')}</Link>
        </p>
        <KeycloakSection />
        <MaintenanceSection groups={['emergency']} />
      </div></Card>
    );
    case 'monitoring': return (
      <Card><div className={STACK}>
        <PrometheusSdSection />
        <GlobalpingSection />
        <MaintenanceSection groups={['health']} />
      </div></Card>
    );
    // The VPN module off (or not reported yet): nothing — the deep link keeps its place until the features load.
    case 'vpn': return features.vpn ? (
      <Card><Suspense fallback={<p className="text-sm text-content-muted">{t('common:loading')}</p>}>
        <VpnSettingsSection />
      </Suspense></Card>
    ) : null;
  }
}
