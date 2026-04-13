import { useNavigate } from 'react-router-dom';
import { ServerIcon } from '@heroicons/react/24/outline';
import { primaryBackendUrl } from '../../lib/backendDisplay';
import type { Service, ServiceStatus } from '../../types/models';

const statusColors: Record<ServiceStatus, string> = {
  ONLINE: 'bg-green-500/20 text-green-300',
  OFFLINE: 'bg-red-500/20 text-red-300',
  UNKNOWN: 'bg-gray-500/20 text-gray-300',
  MAINTENANCE: 'bg-yellow-500/20 text-yellow-300',
};

export default function ServiceGridItem({ service: s }: { service: Service }) {
  const navigate = useNavigate();
  const url = primaryBackendUrl(s);
  const isOnline = s.status === 'ONLINE';

  return (
    <div
      onClick={() => navigate(`/services/${s.id}`)}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary ${
        isOnline ? 'border-green-500/30' : 'border-border'
      }`}
    >
      <div className="flex items-center gap-3 mb-3">
        <div className={`p-2 rounded-lg ${isOnline ? 'bg-green-500/20' : 'bg-surface-tertiary'}`}>
          <ServerIcon className={`h-5 w-5 ${isOnline ? 'text-green-400' : 'text-content-secondary'}`} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-content-primary truncate">{s.name}</p>
          {url && <p className="text-xs font-mono text-content-muted truncate">{url}</p>}
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-content-muted">
        <span className={`px-1.5 py-0.5 rounded ${statusColors[s.status]}`}>{s.status}</span>
        {s.environment && <span>{s.environment}</span>}
      </div>
    </div>
  );
}
