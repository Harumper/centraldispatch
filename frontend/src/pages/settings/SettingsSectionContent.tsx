// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings refonte, lot 1 — what each section renders: the historical tab contents, unchanged (moved out of Settings.tsx). */
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import GeneralTab from './GeneralTab';
import CertificatesSection from './CertificatesSection';
import { certAnchor } from './certSubsections';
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
    case 'general': return <GeneralTab />;
    case 'certificates': return <CertificatesSection />; // lot 3: in sub-sections, the Master TLS source included
    // Night lot 3 → refonte lot 3: the Master's TLS source moved to Certificates (a pointer stays here);
    // the Master HA state (Pro) remains until lot 4 takes it to System.
    case 'advanced': return (
      <div className={STACK}>
        <div className="space-y-2">
          <p className="text-sm text-content-muted" data-testid="advanced-intro">{t('settings:advanced.intro')}</p>
          <Link to={`/settings/certificates#${certAnchor('masterTls')}`} className="inline-block text-sm text-primary-400 hover:text-primary-300" data-testid="advanced-master-tls-moved">
            {t('settings:advanced.masterTlsMoved')}
          </Link>
        </div>
        {features.masterHa && <Suspense fallback={null}><HaStatusSection /></Suspense>}
      </div>
    );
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
        <KeycloakSection />
        <MaintenanceSection groups={['emergency']} />
      </div>
    );
    case 'containers': return (
      <div className={STACK}>
        <ContainerUpdatesSection />
        <TraefikImageSection />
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
