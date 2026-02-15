import {
  ScaleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
} from '@heroicons/react/24/outline';
import type { Service } from '../../types/models';

interface BackendsSectionProps {
  service: Service;
  isOpen: boolean;
  onToggle: () => void;
}

export default function BackendsSection({ service, isOpen, onToggle }: BackendsSectionProps) {
  if (!service.loadBalancer) return null;

  return (
    <div className="border-b border-gray-700">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between p-4 hover:bg-gray-750"
      >
        <div className="flex items-center gap-2">
          {isOpen ? (
            <ChevronDownIcon className="h-4 w-4 text-gray-400" />
          ) : (
            <ChevronRightIcon className="h-4 w-4 text-gray-400" />
          )}
          <ScaleIcon className="h-4 w-4 text-purple-400" />
          <span className="text-white font-medium">Backends</span>
          <span className="text-xs text-gray-500">({service.backends?.length || 0})</span>
        </div>
      </button>

      {isOpen && (
        <div className="p-4 pt-0 space-y-2">
          <div className="text-xs text-gray-500 mb-2">
            Strategy: {service.lbStrategy?.toLowerCase().replace('_', ' ')}
          </div>
          {service.backends?.map((backend, idx) => (
            <div key={backend.id || idx} className="flex items-center gap-3 p-3 bg-gray-900/50 rounded-lg">
              <span className={`w-2 h-2 rounded-full ${
                backend.healthy !== false ? 'bg-green-400' : 'bg-red-400'
              }`} />
              <span className="text-white font-mono text-sm flex-1">{backend.url}</span>
              {service.lbStrategy === 'WEIGHTED' && backend.weight && (
                <span className="text-xs text-gray-500">weight: {backend.weight}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
