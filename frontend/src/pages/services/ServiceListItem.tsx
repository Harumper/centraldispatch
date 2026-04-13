import { useNavigate } from 'react-router-dom';
import { ServerIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { primaryBackendUrl } from '../../lib/backendDisplay';
import DataViewActions from '../../components/DataView/DataViewActions';
import DataViewIcon from '../../components/DataView/DataViewIcon';
import type { Service, ServiceStatus } from '../../types/models';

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

interface Props {
  service: Service;
  onHealthCheck?: (id: string) => void;
  isHealthChecking?: boolean;
}

export default function ServiceListItem({ service: s, onHealthCheck, isHealthChecking }: Props) {
  const navigate = useNavigate();
  const url = primaryBackendUrl(s);
  const routeCount = (s as Service & { _count?: { routes?: number } })._count?.routes || s.routes?.length || 0;
  const isOnline = s.status === 'ONLINE';

  return (
    <div
      onClick={() => navigate(`/services/${s.id}`)}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary flex items-center gap-4 ${
        isOnline ? 'border-green-500/30' : 'border-border'
      }`}
    >
      <DataViewIcon
        icon={ServerIcon}
        color={isOnline ? 'text-green-400' : 'text-content-secondary'}
        bg={isOnline ? 'bg-green-500/20' : 'bg-surface-tertiary'}
      />

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-content-primary truncate">{s.name}</span>
          <span className={`text-xs px-2 py-0.5 rounded ${statusColors[s.status]}`}>{s.status}</span>
          {s.environment && (
            <span className={`text-xs px-2 py-0.5 rounded ${envColors[s.environment] ?? 'bg-surface-tertiary text-content-secondary'}`}>{s.environment}</span>
          )}
        </div>
        <div className="flex items-center gap-3 mt-1 text-xs text-content-muted">
          {url && <span className="font-mono truncate">{url}</span>}
          <span>{routeCount} route{routeCount !== 1 ? 's' : ''}</span>
          {s.tags?.length > 0 && s.tags.slice(0, 3).map((tag, i) => (
            <span key={i} className="px-1.5 py-0.5 rounded bg-surface-tertiary text-content-secondary">{tag}</span>
          ))}
        </div>
      </div>

      <DataViewActions
        detailTo={`/services/${s.id}`}
        primaryAction={onHealthCheck ? {
          label: 'Health check',
          icon: ArrowPathIcon,
          onClick: () => onHealthCheck(s.id),
          disabled: isHealthChecking,
          spinning: isHealthChecking,
        } : undefined}
      />
    </div>
  );
}
