import { useNavigate } from 'react-router-dom';
import { GlobeAltIcon, ShieldCheckIcon, SignalIcon } from '@heroicons/react/24/outline';
import type { DomainWithCounts } from './DomainCard';

const statusColors: Record<string, string> = {
  ACTIVE: 'bg-green-500/20 text-green-300',
  INACTIVE: 'bg-gray-500/20 text-gray-300',
  ERROR: 'bg-red-500/20 text-red-300',
  PENDING_SYNC: 'bg-yellow-500/20 text-yellow-300',
};

export default function DomainGridItem({ domain: d }: { domain: DomainWithCounts }) {
  const navigate = useNavigate();
  const isActive = d.status === 'ACTIVE';

  return (
    <div
      onClick={() => navigate(`/domains/${d.id}`)}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary ${
        isActive ? 'border-green-500/30' : 'border-border'
      }`}
    >
      <div className="flex items-center gap-3 mb-3">
        <div className={`p-2 rounded-lg ${isActive ? 'bg-green-500/20' : 'bg-gray-500/20'}`}>
          <GlobeAltIcon className={`h-5 w-5 ${isActive ? 'text-green-400' : 'text-gray-400'}`} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-content-primary truncate">{d.name}</p>
          <p className="text-xs text-content-muted">{d.provider}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 mb-3">
        <span className={`text-xs px-1.5 py-0.5 rounded ${statusColors[d.status] ?? ''}`}>{d.status}</span>
        {d.certificateType && d.certificateType !== 'NONE' && (
          <span className="text-xs px-1.5 py-0.5 rounded bg-green-500/20 text-green-300 flex items-center gap-0.5">
            <ShieldCheckIcon className="h-3 w-3" />TLS
          </span>
        )}
        {d.dynHost?.enabled && (
          <span className="text-xs px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 flex items-center gap-0.5">
            <SignalIcon className="h-3 w-3" />DH
          </span>
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-content-muted">
        <span>{d._count?.routes || 0} routes</span>
        <span>{d._count?.records || 0} DNS</span>
      </div>
    </div>
  );
}
