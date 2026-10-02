// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BookOpenIcon,
  ShieldExclamationIcon,
  ServerStackIcon,
  GlobeAltIcon,
  CubeIcon,
  CircleStackIcon,
  ScaleIcon,
  ArrowPathIcon,
  BellIcon,
  ArrowDownTrayIcon,
} from '@heroicons/react/24/outline';
import WafSection from './documentation/WafSection';
import LoadBalancerSection from './documentation/LoadBalancerSection';
import TraefikSection from './documentation/TraefikSection';
import DomainsSection from './documentation/DomainsSection';
import LocalDnsSection from './documentation/LocalDnsSection';
import ServicesSection from './documentation/ServicesSection';
import BackendsSection from './documentation/BackendsSection';
import DockerSection from './documentation/DockerSection';
import NotificationsSection from './documentation/NotificationsSection';
import ContainerUpdatesSection from './documentation/ContainerUpdatesSection';

type TabKey = 'waf' | 'load-balancer' | 'traefik' | 'domains' | 'local-dns' | 'services' | 'backends' | 'docker' | 'notifications' | 'updates';

const TAB_CONFIG: Array<{ key: TabKey; i18nKey: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'waf', i18nKey: 'waf', Icon: ShieldExclamationIcon },
  { key: 'load-balancer', i18nKey: 'loadBalancer', Icon: ScaleIcon },
  { key: 'traefik', i18nKey: 'traefik', Icon: ServerStackIcon },
  { key: 'domains', i18nKey: 'domains', Icon: GlobeAltIcon },
  { key: 'local-dns', i18nKey: 'localDns', Icon: GlobeAltIcon },
  { key: 'services', i18nKey: 'services', Icon: CubeIcon },
  { key: 'backends', i18nKey: 'backends', Icon: CircleStackIcon },
  { key: 'docker', i18nKey: 'docker', Icon: ArrowPathIcon },
  { key: 'notifications', i18nKey: 'notifications', Icon: BellIcon },
  { key: 'updates', i18nKey: 'updates', Icon: ArrowDownTrayIcon },
];

export default function Documentation() {
  const { t } = useTranslation(['docs', 'common']);
  const [activeTab, setActiveTab] = useState<TabKey>('waf');

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-1">
          <BookOpenIcon className="h-7 w-7 text-primary-500" />
          <h1 className="text-2xl font-bold text-content-primary">{t('docs:title')}</h1>
        </div>
        <p className="text-content-secondary mt-1">{t('docs:subtitle')}</p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-8 pb-4 border-b border-border/50">
        {TAB_CONFIG.map(({ key, i18nKey, Icon }) => (
          <button key={key} onClick={() => setActiveTab(key)}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === key ? 'bg-primary-600 text-content-primary' : 'bg-surface-secondary text-content-secondary hover:bg-surface-tertiary hover:text-content-primary'
            }`}>
            <Icon className="h-4 w-4" />
            {t(`docs:tabs.${i18nKey}`)}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="bg-surface-secondary rounded-xl border border-border p-8">
        {activeTab === 'waf' && <WafSection />}
        {activeTab === 'load-balancer' && <LoadBalancerSection />}
        {activeTab === 'traefik' && <TraefikSection />}
        {activeTab === 'domains' && <DomainsSection />}
        {activeTab === 'local-dns' && <LocalDnsSection />}
        {activeTab === 'services' && <ServicesSection />}
        {activeTab === 'backends' && <BackendsSection />}
        {activeTab === 'docker' && <DockerSection />}
        {activeTab === 'notifications' && <NotificationsSection />}
        {activeTab === 'updates' && <ContainerUpdatesSection />}
      </div>
    </div>
  );
}
