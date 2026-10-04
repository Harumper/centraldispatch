// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import {
  Cog6ToothIcon,
  ShieldCheckIcon,
  GlobeAltIcon,
  CircleStackIcon,
  ServerStackIcon,
  UserIcon,
  ArrowTopRightOnSquareIcon,
} from '@heroicons/react/24/outline';
import GeneralTab from './settings/GeneralTab';
import AcmeSection from './settings/AcmeSection';
import ContainerUpdatesSection from './settings/ContainerUpdatesSection';
import ImportExportSection from './settings/ImportExportSection';
import SnapshotsSection from './settings/SnapshotsSection';
import DnsSettingsSection from './settings/DnsSettingsSection';
import MaintenanceSection from './settings/MaintenanceSection';
import LocalZonesSection from './settings/LocalZonesSection';
import TraefikImageSection from './settings/TraefikImageSection';
import PrometheusSdSection from './settings/PrometheusSdSection';
import KeycloakSection from './settings/KeycloakSection';
import GlobalpingSection from './settings/GlobalpingSection';
import AccountTab from './settings/AccountTab';

type TabKey = 'general' | 'certificates' | 'dns' | 'data' | 'system' | 'account';

const TABS: { key: TabKey; icon: React.ComponentType<{ className?: string }>; i18n: string }[] = [
  { key: 'general', icon: Cog6ToothIcon, i18n: 'settings:tabs.general' },
  { key: 'certificates', icon: ShieldCheckIcon, i18n: 'settings:tabs.certificates' },
  { key: 'dns', icon: GlobeAltIcon, i18n: 'settings:tabs.dns' },
  { key: 'data', icon: CircleStackIcon, i18n: 'settings:tabs.data' },
  { key: 'system', icon: ServerStackIcon, i18n: 'settings:tabs.system' },
  { key: 'account', icon: UserIcon, i18n: 'settings:tabs.account' },
];

export default function Settings() {
  const { t } = useTranslation(['settings']);
  const [searchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<TabKey>(TABS.some((tab) => tab.key === requested) ? (requested as TabKey) : 'general');

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-content-primary">{t('settings:title')}</h1>
        <p className="text-content-secondary mt-1">{t('settings:subtitle')}</p>
      </div>

      {/* Tabs — compact, horizontally scrollable on overflow */}
      <div className="flex gap-1.5 mb-6 overflow-x-auto pb-px -mx-1 px-1">
        {TABS.map(({ key, icon: Icon, i18n }) => {
          const active = activeTab === key;
          return (
            <button key={key} onClick={() => setActiveTab(key)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                active ? 'bg-primary-600 text-white' : 'bg-surface-secondary text-content-secondary hover:bg-surface-tertiary hover:text-content-primary'
              }`}>
              <Icon className="h-4 w-4 flex-shrink-0" />
              {t(i18n)}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="bg-surface-secondary rounded-xl border border-border p-5 sm:p-8">
        {activeTab === 'general' && <GeneralTab />}

        {activeTab === 'certificates' && (
          <div className="space-y-10 divide-y divide-border [&>*:not(:first-child)]:pt-10">
            <AcmeSection />
            <MaintenanceSection groups={['certs']} />
          </div>
        )}

        {activeTab === 'dns' && (
          <div className="space-y-10 divide-y divide-border [&>*:not(:first-child)]:pt-10">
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
        )}

        {activeTab === 'data' && (
          <div className="space-y-10 divide-y divide-border [&>*:not(:first-child)]:pt-10">
            <ImportExportSection />
            <SnapshotsSection />
            <MaintenanceSection groups={['backups']} />
          </div>
        )}

        {activeTab === 'system' && (
          <div className="space-y-10 divide-y divide-border [&>*:not(:first-child)]:pt-10">
            <ContainerUpdatesSection />
            <TraefikImageSection />
            <PrometheusSdSection />
            <KeycloakSection />
            <GlobalpingSection />
            <MaintenanceSection groups={['logs', 'other']} />
          </div>
        )}

        {activeTab === 'account' && <AccountTab />}
      </div>
    </div>
  );
}
