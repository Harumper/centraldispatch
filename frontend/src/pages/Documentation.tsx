import { useState } from 'react';
import {
  BookOpenIcon,
  ShieldExclamationIcon,
  ServerStackIcon,
  GlobeAltIcon,
  CubeIcon,
  ScaleIcon,
  ArrowPathIcon,
  BellIcon,
  ArrowDownTrayIcon,
} from '@heroicons/react/24/outline';
import WafSection from './documentation/WafSection';
import LoadBalancerSection from './documentation/LoadBalancerSection';
import TraefikSection from './documentation/TraefikSection';
import DomainsSection from './documentation/DomainsSection';
import ServicesSection from './documentation/ServicesSection';
import DockerSection from './documentation/DockerSection';
import NotificationsSection from './documentation/NotificationsSection';
import ContainerUpdatesSection from './documentation/ContainerUpdatesSection';

type TabKey = 'waf' | 'load-balancer' | 'traefik' | 'domains' | 'services' | 'docker' | 'notifications' | 'updates';

const TAB_CONFIG: Array<{ key: TabKey; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'waf', label: 'WAF', Icon: ShieldExclamationIcon },
  { key: 'load-balancer', label: 'Load Balancer', Icon: ScaleIcon },
  { key: 'traefik', label: 'Traefik', Icon: ServerStackIcon },
  { key: 'domains', label: 'Domains', Icon: GlobeAltIcon },
  { key: 'services', label: 'Services', Icon: CubeIcon },
  { key: 'docker', label: 'Docker', Icon: ArrowPathIcon },
  { key: 'notifications', label: 'Notifications', Icon: BellIcon },
  { key: 'updates', label: 'Updates', Icon: ArrowDownTrayIcon },
];

export default function Documentation() {
  const [activeTab, setActiveTab] = useState<TabKey>('waf');

  return (
    <div className="p-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-1">
          <BookOpenIcon className="h-7 w-7 text-primary-500" />
          <h1 className="text-2xl font-bold text-white">Documentation</h1>
        </div>
        <p className="text-gray-400 mt-1">Complete guide to Traefik Manager features</p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-8 pb-4 border-b border-gray-700/50">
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
        {activeTab === 'waf' && <WafSection />}
        {activeTab === 'load-balancer' && <LoadBalancerSection />}
        {activeTab === 'traefik' && <TraefikSection />}
        {activeTab === 'domains' && <DomainsSection />}
        {activeTab === 'services' && <ServicesSection />}
        {activeTab === 'docker' && <DockerSection />}
        {activeTab === 'notifications' && <NotificationsSection />}
        {activeTab === 'updates' && <ContainerUpdatesSection />}
      </div>
    </div>
  );
}
