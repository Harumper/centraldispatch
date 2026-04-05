import { useState } from 'react';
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

const TAB_CONFIG: Array<{ key: TabKey; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'general', label: 'General', Icon: Cog6ToothIcon },
  { key: 'acme', label: 'ACME / SSL', Icon: ShieldCheckIcon },
  { key: 'updates', label: 'Container Updates', Icon: ArrowDownTrayIcon },
  { key: 'import-export', label: 'Import / Export', Icon: DocumentArrowDownIcon },
  { key: 'account', label: 'Account', Icon: UserIcon },
];

export default function Settings() {
  const [activeTab, setActiveTab] = useState<TabKey>('general');

  return (
    <div className="p-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">Settings</h1>
        <p className="text-gray-400 mt-1">Application configuration and preferences</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-8 pb-4 border-b border-gray-700/50">
        {TAB_CONFIG.map(({ key, label, Icon }) => (
          <button key={key} onClick={() => setActiveTab(key)}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === key ? 'bg-primary-600 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white'
            }`}>
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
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
