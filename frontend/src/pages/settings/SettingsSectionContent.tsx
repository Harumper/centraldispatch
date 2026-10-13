// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings refonte, lot 1 — what each section renders: the historical tab contents, unchanged (moved out of Settings.tsx). */
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowTopRightOnSquareIcon, UsersIcon } from '@heroicons/react/24/outline';
import { Link } from 'react-router-dom';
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

export default function SettingsSectionContent({ section }: { section: SettingsSectionKey }) {
  const { t } = useTranslation(['settings', 'common']);
  const features = useFeatures();
  switch (section) {
    // Lot 4: System = the application and its state (ex-General), the container updates and the Traefik image
    // (ex-Containers), the Master HA state (Pro, ex-Advanced).
    case 'system': return (
      <div className={STACK}>
        <GeneralTab />
        <ContainerUpdatesSection />
        <TraefikImageSection />
        {features.masterHa && <Suspense fallback={null}><HaStatusSection /></Suspense>}
      </div>
    );
    case 'certificates': return <CertificatesSection />; // lot 3: in sub-sections, the Master TLS source included
    case 'dns': return (
      <div className={STACK}>
        <DnsSettingsSection />
        <LocalZonesSection />
        <MaintenanceSection groups={['localDns']} />
        <div>
          <a href={`http://${window.location.hostname}:23080`} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-surface-tertiary hover:bg-surface-tertiary/80 text-content-primary rounded-lg">
            {t('settings:dnsTab.technitiumUi')} <ArrowTopRightOnSquareIcon className="h-4 w-4" />
          </a>
          <p className="text-xs text-content-muted mt-2">{t('settings:dnsTab.perDomainNote')}</p>
        </div>
      </div>
    );
    case 'data': return (
      <div className={STACK}>
        <ImportExportSection />
        <SnapshotsSection />
        <MaintenanceSection groups={['backups', 'logs']} />
      </div>
    );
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
