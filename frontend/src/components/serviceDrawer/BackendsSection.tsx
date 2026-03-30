import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import {
  ScaleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
  CheckIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import type { Service, ServiceBackend } from '../../types/models';

interface BackendsSectionProps {
  service: Service;
  isOpen: boolean;
  onToggle: () => void;
  onRefresh?: () => void;
}

interface BackendForm {
  url: string;
  weight: number;
}

export default function BackendsSection({ service, isOpen, onToggle, onRefresh }: BackendsSectionProps) {
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [backends, setBackends] = useState<BackendForm[]>([]);

  const startEditing = () => {
    setBackends(
      (service.backends || []).map(b => ({ url: b.url, weight: b.weight || 1 }))
    );
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
    setBackends([]);
  };

  const addBackend = () => {
    setBackends([...backends, { url: '', weight: 1 }]);
  };

  const removeBackend = (idx: number) => {
    setBackends(backends.filter((_, i) => i !== idx));
  };

  const updateBackend = (idx: number, field: keyof BackendForm, value: string | number) => {
    const updated = [...backends];
    updated[idx] = { ...updated[idx], [field]: value };
    setBackends(updated);
  };

  const saveMutation = useMutation({
    mutationFn: () => serviceApi.updateService(service.id, {
      loadBalancer: backends.length > 0,
      backends: backends.filter(b => b.url.trim()),
    }),
    onSuccess: () => {
      toast.success('Backends updated');
      setIsEditing(false);
      queryClient.invalidateQueries({ queryKey: ['services'] });
      onRefresh?.();
    },
    onError: (error: { response?: { data?: { error?: string } } }) => {
      toast.error(error.response?.data?.error || 'Failed to update backends');
    },
  });

  // Show for all services (not just load-balanced) since backends are the source of truth
  const hasBackends = service.backends && service.backends.length > 0;
  if (!service.loadBalancer && !hasBackends) return null;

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
        {!isEditing && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              startEditing();
              if (!isOpen) onToggle();
            }}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          >
            <PencilIcon className="h-4 w-4" />
          </button>
        )}
      </button>

      {isOpen && (
        <div className="p-4 pt-0 space-y-2">
          {service.lbStrategy && (
            <div className="text-xs text-gray-500 mb-2">
              Strategy: {service.lbStrategy.toLowerCase().replace('_', ' ')}
            </div>
          )}

          {isEditing ? (
            <div className="space-y-2">
              {backends.map((backend, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={backend.url}
                    onChange={(e) => updateBackend(idx, 'url', e.target.value)}
                    placeholder="http://10.0.0.1:8080"
                    className="flex-1 px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white font-mono text-sm focus:outline-none focus:border-primary-500"
                  />
                  {service.lbStrategy === 'WEIGHTED' && (
                    <input
                      type="number"
                      value={backend.weight}
                      onChange={(e) => updateBackend(idx, 'weight', parseInt(e.target.value) || 1)}
                      className="w-16 px-2 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500"
                      min={1}
                    />
                  )}
                  <button
                    onClick={() => removeBackend(idx)}
                    className="p-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <button
                onClick={addBackend}
                className="flex items-center gap-1 text-sm text-primary-400 hover:text-primary-300 py-1"
              >
                <PlusIcon className="h-4 w-4" />
                Add backend
              </button>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={cancelEditing}
                  className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
                  title="Cancel"
                >
                  <XMarkIcon className="h-5 w-5" />
                </button>
                <button
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending}
                  className="p-1.5 text-green-400 hover:text-green-300 hover:bg-green-500/10 rounded disabled:opacity-50"
                  title="Save"
                >
                  <CheckIcon className="h-5 w-5" />
                </button>
              </div>
            </div>
          ) : (
            <>
              {service.backends?.map((backend: ServiceBackend, idx: number) => (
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
            </>
          )}
        </div>
      )}
    </div>
  );
}
