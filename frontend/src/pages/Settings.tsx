import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Cog6ToothIcon,
  ShieldCheckIcon,
  ArrowDownTrayIcon,
  DocumentArrowDownIcon,
  UserIcon,
} from '@heroicons/react/24/outline';
import GeneralTab from './settings/GeneralTab';
import AcmeSection from './settings/AcmeSection';
import ContainerUpdatesSection from './settings/ContainerUpdatesSection';
import ImportExportSection from './settings/ImportExportSection';
import AccountTab from './settings/AccountTab';

type TabKey = 'general' | 'acme' | 'updates' | 'import-export' | 'account';

const TAB_ICONS: Record<TabKey, React.ComponentType<{ className?: string }>> = {
  general: Cog6ToothIcon,
  acme: ShieldCheckIcon,
  updates: ArrowDownTrayIcon,
  'import-export': DocumentArrowDownIcon,
  account: UserIcon,
};

const TAB_KEYS: TabKey[] = ['general', 'acme', 'updates', 'import-export', 'account'];

const TAB_I18N: Record<TabKey, string> = {
  general: 'settings:tabs.general',
  acme: 'settings:tabs.acme',
  updates: 'settings:tabs.containerUpdates',
  'import-export': 'settings:tabs.importExport',
  account: 'settings:tabs.account',
};

export default function Settings() {
  const { t } = useTranslation(['settings']);
  const [activeTab, setActiveTab] = useState<TabKey>('general');

  return (
    <div className="p-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">{t('settings:title')}</h1>
        <p className="text-gray-400 mt-1">{t('settings:subtitle')}</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-8 pb-4 border-b border-gray-700/50">
        {TAB_KEYS.map((key) => {
          const Icon = TAB_ICONS[key];
          const label = t(TAB_I18N[key]);
          return (
          <button key={key} onClick={() => setActiveTab(key)}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === key ? 'bg-primary-600 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white'
            }`}>
            <Icon className="h-4 w-4" />
            {label}
          </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="bg-gray-800 rounded-xl border border-gray-700 p-8">
        {activeTab === 'general' && <GeneralTab />}
        {activeTab === 'acme' && <AcmeSection />}
        {activeTab === 'updates' && <ContainerUpdatesSection />}
        {activeTab === 'import-export' && <ImportExportSection />}
        {activeTab === 'account' && <AccountTab />}
      </div>
    </div>
  );
}
