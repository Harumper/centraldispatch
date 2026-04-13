import { useNavigate } from 'react-router-dom';
import { ServerStackIcon } from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../types/models';

export default function InstanceGridItem({ instance: i }: { instance: TraefikInstance }) {
  const navigate = useNavigate();
  const isRunning = i.status === 'RUNNING';

  return (
    <div
      onClick={() => navigate(`/containers/${i.id}`)}
      className={`bg-surface-secondary rounded-xl p-5 border transition-colors cursor-pointer hover:border-border-secondary ${
        isRunning ? 'border-green-500/30' : 'border-border'
      }`}
    >
      <div className="flex items-center gap-3 mb-3">
        <div className={`p-2 rounded-lg ${i.role === 'MASTER' ? 'bg-purple-500/20' : 'bg-blue-500/20'}`}>
          <ServerStackIcon className={`h-5 w-5 ${i.role === 'MASTER' ? 'text-purple-400' : 'text-blue-400'}`} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-content-primary truncate">{i.name}</p>
          <p className="text-xs text-content-muted">{i.role}</p>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-content-muted">
        <span>{i.domains?.length || 0} domains</span>
        <span className={`px-1.5 py-0.5 rounded ${isRunning ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300'}`}>
          {i.status}
        </span>
      </div>
    </div>
  );
}
