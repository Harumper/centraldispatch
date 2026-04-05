import {
  TrashIcon,
  ArrowPathIcon,
  ServerIcon,
  EyeIcon,
  EllipsisVerticalIcon,
} from '@heroicons/react/24/outline';
import { useState, useRef, useEffect } from 'react';
import type { Service, ServiceStatus } from '../../types/models';
import { useConfirm } from '../../components/ConfirmModal';

interface ServiceCardProps {
  service: Service;
  onView: (service: Service) => void;
  onDelete: (id: string) => void;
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
  service, onView, onDelete, onHealthCheck, isHealthChecking,
}: ServiceCardProps) {
  const confirm = useConfirm();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    if (menuOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const handleArchive = async () => {
    setMenuOpen(false);
    if (await confirm({ title: 'Archive service', message: `Archive "${service.name}"? It can be restored within 30 days.`, confirmLabel: 'Archive', variant: 'warning' })) {
      onDelete(service.id);
    }
  };

  const url = getServiceUrl(service);
  const routeCount = (service as Service & { _count?: { routes?: number } })._count?.routes || service.routes?.length || 0;

  return (
    <div className="bg-gray-900/50 rounded-lg p-4 border border-gray-700/50 hover:border-gray-600 transition-colors">
      <div className="flex items-start justify-between">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className={`p-2 rounded-lg flex-shrink-0 ${service.status === 'ONLINE' ? 'bg-green-500/20' : 'bg-gray-700'}`}>
            <ServerIcon className={`h-5 w-5 ${service.status === 'ONLINE' ? 'text-green-400' : 'text-gray-400'}`} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-white font-medium truncate">{service.name}</h3>
              <span className={`text-xs px-2 py-0.5 rounded ${statusColors[service.status]}`}>{service.status}</span>
            </div>
            {url && (
              <p className="text-xs font-mono text-gray-400 mt-1 truncate">{url}</p>
            )}
            <div className="flex items-center gap-3 mt-2 flex-wrap">
              {service.environment && (
                <span className={`text-xs px-2 py-0.5 rounded ${envColors[service.environment] || 'bg-gray-700 text-gray-300'}`}>
                  {service.environment}
                </span>
              )}
              <span className="text-xs text-gray-500">{routeCount} route{routeCount !== 1 ? 's' : ''}</span>
            </div>
            {service.tags?.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {service.tags.slice(0, 3).map((tag, idx) => (
                  <span key={idx} className="text-xs px-2 py-0.5 bg-gray-700 rounded text-gray-300">{tag}</span>
                ))}
                {service.tags.length > 3 && (
                  <span className="text-xs px-2 py-0.5 text-gray-500">+{service.tags.length - 3}</span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={() => onView(service)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-primary-400 hover:bg-primary-500/20 rounded-lg transition-colors">
            <EyeIcon className="h-4 w-4" /> Details
          </button>
          <div className="relative" ref={menuRef}>
            <button onClick={() => setMenuOpen(!menuOpen)}
              className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors">
              <EllipsisVerticalIcon className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full mt-1 w-44 bg-gray-800 border border-gray-700 rounded-lg shadow-xl z-10 py-1">
                <button onClick={() => { setMenuOpen(false); onHealthCheck(service.id); }} disabled={isHealthChecking}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-300 hover:bg-gray-700 transition-colors">
                  <ArrowPathIcon className={`h-4 w-4 ${isHealthChecking ? 'animate-spin' : ''}`} /> Health Check
                </button>
                <button onClick={handleArchive}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-400 hover:bg-gray-700 transition-colors">
                  <TrashIcon className="h-4 w-4" /> Archive
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
