import { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDownIcon, PlusIcon, MagnifyingGlassIcon, ServerStackIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import toast from 'react-hot-toast';
import { backendApi } from '../services/api';
import type { Backend } from '../types/models';
import BackendForm, { type BackendFormData } from '../pages/backends/BackendForm';

interface BackendSelectorProps {
  value: string | null;
  onChange: (backendId: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

export default function BackendSelector({ value, onChange, placeholder = 'Select a backend...', disabled }: BackendSelectorProps) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const { data: backends } = useQuery<Backend[]>({
    queryKey: ['backends'],
    queryFn: () => backendApi.list().then((r: AxiosResponse) => r.data),
  });

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const filtered = useMemo(() => {
    if (!backends) return [];
    if (!search) return backends;
    const q = search.toLowerCase();
    return backends.filter((b) => b.name.toLowerCase().includes(q) || b.host.toLowerCase().includes(q));
  }, [backends, search]);

  const selected = backends?.find((b) => b.id === value);

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, BackendFormData>({
    mutationFn: (data) => backendApi.create(data as unknown as Record<string, unknown>),
    onSuccess: (r) => {
      toast.success('Backend created');
      queryClient.invalidateQueries({ queryKey: ['backends'] });
      setShowCreateModal(false);
      setIsOpen(false);
      if (r.data?.id) onChange(r.data.id);
    },
    onError: (e) => toast.error(e.response?.data?.error || 'Failed to create backend'),
  });

  return (
    <>
      <div ref={wrapperRef} className="relative">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen(!isOpen)}
          className="w-full flex items-center justify-between px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500 disabled:opacity-50"
        >
          {selected ? (
            <div className="flex items-center gap-2 min-w-0">
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${selected.reachable ? 'bg-green-400' : 'bg-red-400'}`} />
              <span className="truncate">{selected.name}</span>
              <span className="text-xs text-gray-400 font-mono truncate">({selected.host})</span>
            </div>
          ) : (
            <span className="text-gray-400">{placeholder}</span>
          )}
          <ChevronDownIcon className="h-4 w-4 text-gray-400 flex-shrink-0" />
        </button>

        {isOpen && (
          <div className="absolute z-30 mt-1 w-full bg-gray-800 border border-gray-700 rounded-lg shadow-xl max-h-80 overflow-hidden flex flex-col">
            <div className="p-2 border-b border-gray-700">
              <div className="relative">
                <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name or host..."
                  className="w-full pl-8 pr-2 py-1.5 bg-gray-900 border border-gray-700 rounded text-white text-sm focus:outline-none focus:border-primary-500"
                  autoFocus
                />
              </div>
            </div>
            <div className="overflow-y-auto flex-1">
              {filtered.length === 0 ? (
                <div className="p-6 text-center">
                  <ServerStackIcon className="h-8 w-8 text-gray-600 mx-auto mb-2" />
                  <p className="text-sm text-gray-400">No backends found</p>
                </div>
              ) : (
                filtered.map((b) => {
                  const count = b._count?.services || 0;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => { onChange(b.id); setIsOpen(false); setSearch(''); }}
                      className={`w-full flex items-center gap-3 px-3 py-2 hover:bg-gray-700 text-left ${
                        b.id === value ? 'bg-primary-500/10' : ''
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${b.reachable ? 'bg-green-400' : 'bg-red-400'}`} />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm text-white truncate">{b.name}</div>
                        <div className="text-xs text-gray-400 font-mono truncate">{b.host}</div>
                      </div>
                      {count > 0 && (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-gray-700 text-gray-300">{count}</span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="flex items-center justify-center gap-2 px-3 py-2.5 border-t border-gray-700 text-sm text-primary-400 hover:text-primary-300 hover:bg-gray-700"
            >
              <PlusIcon className="h-4 w-4" />
              Create new backend
            </button>
          </div>
        )}
      </div>

      {showCreateModal && (
        <BackendForm
          onSubmit={(data) => createMutation.mutate(data)}
          onClose={() => setShowCreateModal(false)}
          isSubmitting={createMutation.isPending}
          title="Create backend"
        />
      )}
    </>
  );
}
