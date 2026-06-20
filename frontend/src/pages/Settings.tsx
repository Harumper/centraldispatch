import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Cog6ToothIcon,
  ShieldCheckIcon,
  ArrowDownTrayIcon,
  DocumentArrowDownIcon,
  ArchiveBoxIcon,
  UserIcon,
  GlobeAltIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import GeneralTab from './settings/GeneralTab';
import AcmeSection from './settings/AcmeSection';
import ContainerUpdatesSection from './settings/ContainerUpdatesSection';
import ImportExportSection from './settings/ImportExportSection';
import SnapshotsSection from './settings/SnapshotsSection';
import DnsSettingsSection from './settings/DnsSettingsSection';
import MaintenanceSection from './settings/MaintenanceSection';
import AccountTab from './settings/AccountTab';

type TabKey = 'general' | 'acme' | 'dns' | 'updates' | 'import-export' | 'backups' | 'maintenance' | 'account';

const TAB_ICONS: Record<TabKey, React.ComponentType<{ className?: string }>> = {
  general: Cog6ToothIcon,
  acme: ShieldCheckIcon,
  dns: GlobeAltIcon,
  updates: ArrowDownTrayIcon,
  'import-export': DocumentArrowDownIcon,
  backups: ArchiveBoxIcon,
  maintenance: WrenchScrewdriverIcon,
  account: UserIcon,
};

const TAB_KEYS: TabKey[] = ['general', 'acme', 'dns', 'updates', 'import-export', 'backups', 'maintenance', 'account'];

const TAB_I18N: Record<TabKey, string> = {
  general: 'settings:tabs.general',
  acme: 'settings:tabs.acme',
  dns: 'settings:tabs.dns',
  updates: 'settings:tabs.containerUpdates',
  'import-export': 'settings:tabs.importExport',
  backups: 'settings:tabs.backups',
  maintenance: 'settings:tabs.maintenance',
  account: 'settings:tabs.account',
};

export default function Settings() {
  const { t } = useTranslation(['settings']);
  const [activeTab, setActiveTab] = useState<TabKey>('general');

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-content-primary">{t('settings:title')}</h1>
        <p className="text-content-secondary mt-1">{t('settings:subtitle')}</p>
      </div>

      {/* Mobile: dropdown selector */}
      <div className="md:hidden mb-4">
        <select
          value={activeTab}
          onChange={(e) => setActiveTab(e.target.value as TabKey)}
          className="w-full px-4 py-2.5 bg-surface-secondary border border-border rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50"
        >
          {TAB_KEYS.map((key) => (
            <option key={key} value={key}>{t(TAB_I18N[key])}</option>
          ))}
        </select>
      </div>

      <div className="md:flex md:gap-6">
        {/* Desktop: vertical sidebar */}
        <nav className="hidden md:block md:w-56 md:flex-shrink-0">
          <div className="flex flex-col gap-1 sticky top-8">
            {TAB_KEYS.map((key) => {
              const Icon = TAB_ICONS[key];
              const label = t(TAB_I18N[key]);
              const active = activeTab === key;
              return (
                <button key={key} onClick={() => setActiveTab(key)} title={label}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-left transition-colors ${
                    active ? 'bg-primary-600 text-white' : 'text-content-secondary hover:bg-surface-tertiary hover:text-content-primary'
                  }`}>
                  <Icon className="h-5 w-5 flex-shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Tab Content */}
        <div className="flex-1 min-w-0 bg-surface-secondary rounded-xl border border-border p-5 sm:p-8">
          {activeTab === 'general' && <GeneralTab />}
          {activeTab === 'acme' && <AcmeSection />}
          {activeTab === 'dns' && <DnsSettingsSection />}
          {activeTab === 'updates' && <ContainerUpdatesSection />}
          {activeTab === 'import-export' && <ImportExportSection />}
          {activeTab === 'backups' && <SnapshotsSection />}
          {activeTab === 'maintenance' && <MaintenanceSection />}
          {activeTab === 'account' && <AccountTab />}
        </div>
      </div>
    </div>
  );
}
