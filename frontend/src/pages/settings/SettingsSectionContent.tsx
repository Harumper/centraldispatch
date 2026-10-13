// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — what each section (or sub-section: one short view each) renders. The panels themselves
 * are the historical ones, unchanged; only where they appear moved.
 */
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowTopRightOnSquareIcon, UsersIcon } from '@heroicons/react/24/outline';
import GeneralTab from './GeneralTab';
import CertificatesSection from './CertificatesSection';
import ContainerUpdatesSection from './ContainerUpdatesSection';
import ImportExportSection from './ImportExportSection';
import SnapshotsSection from './SnapshotsSection';
import DnsSettingsSection from './DnsSettingsSection';
import MaintenanceSection from './MaintenanceSection';
import LocalZonesSection from './LocalZonesSection';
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

/** System: the application and its state (ex-General), container updates, Traefik image (ex-Containers), Master HA (Pro). */
function SystemView({ subsection }: { subsection?: string }) {
  const features = useFeatures();
  if (subsection === 'overview') return <GeneralTab />;
  if (subsection === 'updates') return <ContainerUpdatesSection />;
  if (subsection === 'traefik-image') return <TraefikImageSection />;
  if (subsection === 'ha' && features.masterHa) return <Suspense fallback={null}><HaStatusSection /></Suspense>;
  return null;
}

/** DNS & network: the Technitium server (+ its UI), then the local zones and their split-DNS surveillance. */
function DnsView({ subsection }: { subsection?: string }) {
  const { t } = useTranslation(['settings']);
  if (subsection === 'server') return (
    <div className={STACK}>
      <DnsSettingsSection />
      <div>
        <a href={`http://${window.location.hostname}:23080`} target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg">
          {t('settings:dnsTab.technitiumUi')} <ArrowTopRightOnSquareIcon className="h-4 w-4" />
        </a>
        <p className="text-xs text-content-muted mt-2">{t('settings:dnsTab.perDomainNote')}</p>
      </div>
    </div>
  );
  if (subsection === 'local-zones') return <div className={STACK}><LocalZonesSection /><MaintenanceSection groups={['localDns']} /></div>;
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
    case 'certificates': return <CertificatesSection subsection={subsection} />;
    case 'dns': return <DnsView subsection={subsection} />;
    case 'data': return <DataSectionView subsection={subsection} />;
    case 'auth': return (
      <div className={STACK}>
        {/* Settings refonte: the accounts themselves stay in the main navigation (Users) — cross-link */}
        <p className="text-sm text-content-muted flex flex-wrap items-center gap-2" data-testid="access-users-link">
          <UsersIcon className="h-4 w-4 flex-shrink-0" />{t('settings:access.usersHint')}
          <Link to="/users" className="text-primary-400 hover:text-primary-300">{t('settings:access.usersLink')}</Link>
        </p>
        <KeycloakSection />
        <MaintenanceSection groups={['emergency']} />
      </div>
    );
    case 'monitoring': return (
      <div className={STACK}>
        <PrometheusSdSection />
        <GlobalpingSection />
        <MaintenanceSection groups={['health']} />
      </div>
    );
    // The VPN module off (or not reported yet): nothing — the deep link keeps its place until the features load.
    case 'vpn': return features.vpn ? (
      <Suspense fallback={<p className="text-sm text-content-muted">{t('common:loading')}</p>}>
        <VpnSettingsSection />
      </Suspense>
    ) : null;
  }
}
