import {
  ArrowPathIcon,
  ServerIcon,
  EyeIcon,
  EllipsisVerticalIcon,
} from '@heroicons/react/24/outline';
import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { Service, ServiceStatus } from '../../types/models';

interface ServiceCardProps {
  service: Service;
  onView: (service: Service) => void;
  onHealthCheck: (id: string) => void;
  isHealthChecking: boolean;
}

const statusColors: Record<ServiceStatus, string> = {
  ONLINE: 'bg-green-500/20 text-green-300',
  OFFLINE: 'bg-red-500/20 text-red-300',
  UNKNOWN: 'bg-gray-500/20 text-gray-300',
  MAINTENANCE: 'bg-yellow-500/20 text-yellow-300',
};

const envColors: Record<string, string> = {
  production: 'bg-red-500/20 text-red-300',
  staging: 'bg-yellow-500/20 text-yellow-300',
  development: 'bg-blue-500/20 text-blue-300',
  testing: 'bg-purple-500/20 text-purple-300',
};

function getServiceUrl(service: Service): string {
  if (service.backends?.length) return service.backends[0].url;
  if (service.host) return `${service.protocol || 'http'}://${service.host}:${service.port || 80}`;
  return '';
}

export default function ServiceCard({
  service, onView, onHealthCheck, isHealthChecking,
}: ServiceCardProps) {
  const { t } = useTranslation(['services', 'common']);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    if (menuOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const url = getServiceUrl(service);
  const routeCount = (service as Service & { _count?: { routes?: number } })._count?.routes || service.routes?.length || 0;

  return (
    <div className="bg-surface-tertiary rounded-lg p-4 border border-border/50 hover:border-border-secondary transition-colors">
      <div className="flex items-start justify-between">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className={`p-2 rounded-lg flex-shrink-0 ${service.status === 'ONLINE' ? 'bg-green-500/20' : 'bg-surface-tertiary'}`}>
            <ServerIcon className={`h-5 w-5 ${service.status === 'ONLINE' ? 'text-green-400' : 'text-content-secondary'}`} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-content-primary font-medium truncate">{service.name}</h3>
              <span className={`text-xs px-2 py-0.5 rounded ${statusColors[service.status]}`}>{service.status}</span>
            </div>
            {url && (
              <p className="text-xs font-mono text-content-secondary mt-1 truncate">{url}</p>
            )}
            <div className="flex items-center gap-3 mt-2 flex-wrap">
              {service.environment && (
                <span className={`text-xs px-2 py-0.5 rounded ${envColors[service.environment] || 'bg-surface-tertiary text-content-secondary'}`}>
                  {service.environment}
                </span>
              )}
              <span className="text-xs text-content-muted">{routeCount} route{routeCount !== 1 ? 's' : ''}</span>
            </div>
            {service.tags?.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {service.tags.slice(0, 3).map((tag, idx) => (
                  <span key={idx} className="text-xs px-2 py-0.5 bg-surface-tertiary rounded text-content-secondary">{tag}</span>
                ))}
                {service.tags.length > 3 && (
                  <span className="text-xs px-2 py-0.5 text-content-muted">+{service.tags.length - 3}</span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={() => onView(service)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-primary-400 hover:bg-primary-500/20 rounded-lg transition-colors">
            <EyeIcon className="h-4 w-4" /> {t('common:details')}
          </button>
          <div className="relative" ref={menuRef}>
            <button onClick={() => setMenuOpen(!menuOpen)}
              className="p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors">
              <EllipsisVerticalIcon className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full mt-1 w-44 bg-surface-secondary border border-border rounded-lg shadow-xl z-10 py-1">
                <button onClick={() => { setMenuOpen(false); onHealthCheck(service.id); }} disabled={isHealthChecking}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-content-secondary hover:bg-surface-tertiary transition-colors">
                  <ArrowPathIcon className={`h-4 w-4 ${isHealthChecking ? 'animate-spin' : ''}`} /> {t('services:healthCheck')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
