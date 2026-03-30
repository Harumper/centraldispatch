import {
  TrashIcon,
  ArrowPathIcon,
  ServerIcon,
  SignalIcon,
  SignalSlashIcon,
  LockClosedIcon,
  LockOpenIcon,
  ShieldCheckIcon,
  ScaleIcon,
  ShieldExclamationIcon,
  PencilIcon,
} from '@heroicons/react/24/outline';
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

function CertificateIcon({ service }: { service: Service }) {
  const hasSecureRoutes = service.routes?.some(r => r.tlsEnabled);
  const certificateTypes = [
    ...new Set(service.routes?.map(r => r.domain?.certificateType).filter(Boolean)),
  ];

  if (!hasSecureRoutes) {
    return <LockOpenIcon className="h-4 w-4 text-gray-500" title="Pas de TLS" />;
  }
  if (certificateTypes.includes('LETSENCRYPT')) {
    return <ShieldCheckIcon className="h-4 w-4 text-green-400" title="Let's Encrypt" />;
  }
  if (certificateTypes.includes('MKCERT')) {
    return <LockClosedIcon className="h-4 w-4 text-blue-400" title="mkcert (local)" />;
  }
  return <LockClosedIcon className="h-4 w-4 text-green-400" title="TLS activé" />;
}

function ServiceRoutes({ service }: { service: Service }) {
  if (!service.routes?.length) return null;

  return (
    <div className="mt-3 pt-3 border-t border-gray-700/50">
      <p className="text-xs text-gray-500 mb-2">Routes:</p>
      <div className="space-y-1">
        {service.routes.slice(0, 3).map((route) => {
          const fullDomain = route.subdomain === '@'
            ? route.domain?.name
            : `${route.subdomain}.${route.domain?.name}`;
          return (
            <div key={route.id} className="flex items-center gap-2">
              <span className="text-sm text-cyan-400 font-mono">
                {fullDomain || 'N/A'}
              </span>
              {route.pathPrefix && (
                <span className="text-xs text-gray-500">{route.pathPrefix}</span>
              )}
              {route.type && route.type !== 'HTTP' && (
                <span className={`text-xs px-1.5 py-0.5 rounded ${
                  route.type === 'TCP' ? 'bg-cyan-500/20 text-cyan-300' : 'bg-amber-500/20 text-amber-300'
                }`}>
                  {route.type}
                </span>
              )}
              {!route.enabled && (
                <span className="text-xs px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">
                  disabled
                </span>
              )}
              {route.wafEnabled && (
                <span className="text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 flex items-center gap-1" title={`WAF: ${route.wafMode} (${route.wafLevel})`}>
                  <ShieldExclamationIcon className="h-3 w-3" />
                  WAF
                </span>
              )}
            </div>
          );
        })}
        {service.routes.length > 3 && (
          <p className="text-xs text-gray-500">+{service.routes.length - 3} more routes</p>
        )}
      </div>
    </div>
  );
}

export default function ServiceCard({
  service,
  onView,
  onDelete,
  onHealthCheck,
  isHealthChecking,
}: ServiceCardProps) {
  const confirm = useConfirm();
  return (
    <div className="bg-gray-900/50 rounded-lg p-4 border border-gray-700/50 hover:border-gray-600 transition-colors">
      <div className="flex items-start justify-between">
        <div className="flex items-start">
          <div className={`p-2 rounded-lg mr-3 ${
            service.status === 'ONLINE' ? 'bg-green-500/20' : 'bg-gray-700'
          }`}>
            <ServerIcon className={`h-5 w-5 ${
              service.status === 'ONLINE' ? 'text-green-400' : 'text-gray-400'
            }`} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-white font-medium">{service.name}</h3>
              <CertificateIcon service={service} />
              <span className={`text-xs px-2 py-0.5 rounded ${statusColors[service.status]}`}>
                {service.status}
              </span>
            </div>
            {service.description && (
              <p className="text-gray-400 text-sm mt-0.5">{service.description}</p>
            )}
            <div className="flex gap-4 mt-2 text-sm text-gray-400">
              {service.loadBalancer ? (
                <span className="flex items-center gap-1">
                  <ScaleIcon className="h-3 w-3 text-purple-400" />
                  <span className="text-xs text-purple-400">
                    {service.backends?.length || 0} backends ({service.lbStrategy?.toLowerCase().replace('_', ' ')})
                  </span>
                </span>
              ) : service.backends?.length ? (
                <span className="flex items-center font-mono text-xs">
                  {service.status === 'ONLINE' ? (
                    <SignalIcon className="h-3 w-3 mr-1 text-green-400" />
                  ) : (
                    <SignalSlashIcon className="h-3 w-3 mr-1 text-red-400" />
                  )}
                  {service.backends[0].url}
                </span>
              ) : (
                <span className="flex items-center font-mono text-xs">
                  {service.status === 'ONLINE' ? (
                    <SignalIcon className="h-3 w-3 mr-1 text-green-400" />
                  ) : (
                    <SignalSlashIcon className="h-3 w-3 mr-1 text-red-400" />
                  )}
                  {service.protocol}://{service.host}:{service.port}
                </span>
              )}
              {service.environment && (
                <span className="px-2 py-0.5 bg-gray-700 rounded text-xs">
                  {service.environment}
                </span>
              )}
              <span className="text-xs">
                {(service as Service & { _count?: { routes?: number } })._count?.routes || service.routes?.length || 0} routes
              </span>
            </div>
            {/* Load balancer backends */}
            {service.loadBalancer && service.backends && service.backends.length > 0 && (
              <div className="mt-2 space-y-1">
                {service.backends.map((backend, idx) => (
                  <div key={backend.id || idx} className="flex items-center gap-2 text-xs font-mono">
                    <span className={`w-2 h-2 rounded-full ${backend.healthy !== false ? 'bg-green-400' : 'bg-red-400'}`} />
                    <span className="text-gray-400">{backend.url}</span>
                    {service.lbStrategy === 'WEIGHTED' && backend.weight && (
                      <span className="text-gray-500">w:{backend.weight}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
            {service.tags?.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {service.tags.map((tag, idx) => (
                  <span
                    key={idx}
                    className="text-xs px-2 py-0.5 bg-gray-700 rounded text-gray-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
            <ServiceRoutes service={service} />
            {service.lastCheckedAt && (
              <p className="text-xs text-gray-500 mt-2">
                Last checked: {new Date(service.lastCheckedAt).toLocaleString()}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onHealthCheck(service.id)}
            disabled={isHealthChecking}
            className="p-2 text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
            title="Check Health"
          >
            <ArrowPathIcon className={`h-4 w-4 ${isHealthChecking ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => onView(service)}
            className="p-2 text-primary-400 hover:bg-primary-500/20 rounded-lg transition-colors"
            title="Edit"
          >
            <PencilIcon className="h-4 w-4" />
          </button>
          <button
            onClick={async () => {
              if (await confirm({ title: 'Archive service', message: `Archive "${service.name}"? It can be restored within 30 days.`, confirmLabel: 'Archive', variant: 'warning' })) {
                onDelete(service.id);
              }
            }}
            className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
            title="Delete"
          >
            <TrashIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
