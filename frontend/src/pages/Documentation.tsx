import { useState } from 'react';
import {
  BookOpenIcon,
  ShieldExclamationIcon,
  ServerStackIcon,
  GlobeAltIcon,
  CubeIcon,
  ScaleIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/outline';
import WafSection from './documentation/WafSection';
import LoadBalancerSection from './documentation/LoadBalancerSection';
import TraefikSection from './documentation/TraefikSection';
import DomainsSection from './documentation/DomainsSection';
import ServicesSection from './documentation/ServicesSection';
import DockerSection from './documentation/DockerSection';

type SectionId = 'waf' | 'load-balancer' | 'traefik' | 'domains' | 'services' | 'docker';

interface Section {
  id: SectionId;
  name: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}

const sections: Section[] = [
  { id: 'waf', name: 'WAF (ModSecurity)', icon: ShieldExclamationIcon },
  { id: 'load-balancer', name: 'Load Balancer', icon: ScaleIcon },
  { id: 'traefik', name: 'Traefik Instances', icon: ServerStackIcon },
  { id: 'domains', name: 'Domains & Routes', icon: GlobeAltIcon },
  { id: 'services', name: 'Services', icon: CubeIcon },
  { id: 'docker', name: 'Docker Provider', icon: ArrowPathIcon },
];

export default function Documentation() {
  const [activeSection, setActiveSection] = useState<SectionId>('waf');

  const renderSection = (): JSX.Element => {
    switch (activeSection) {
      case 'waf':
        return <WafSection />;
      case 'load-balancer':
        return <LoadBalancerSection />;
      case 'traefik':
        return <TraefikSection />;
      case 'domains':
        return <DomainsSection />;
      case 'services':
        return <ServicesSection />;
      case 'docker':
        return <DockerSection />;
      default:
        return <WafSection />;
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <BookOpenIcon className="h-8 w-8 text-primary-500" />
          <h1 className="text-3xl font-bold text-white">Documentation</h1>
        </div>
        <p className="text-gray-400">
          Guide complet des fonctionnalites de Traefik Manager
        </p>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Sidebar */}
        <div className="lg:w-64 flex-shrink-0">
          <nav className="lg:sticky lg:top-6 space-y-1">
            {sections.map((section) => {
              const Icon = section.icon;
              const isActive = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  onClick={() => setActiveSection(section.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-left transition-colors ${
                    isActive
                      ? 'bg-primary-500/20 text-primary-300 border border-primary-500/30'
                      : 'text-gray-400 hover:bg-gray-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="font-medium">{section.name}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Content */}
        <div className="flex-1 bg-gray-800/50 rounded-xl border border-gray-700 p-6 lg:p-8">
          {renderSection()}
        </div>
      </div>
    </div>
  );
}
