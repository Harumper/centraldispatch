import { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDownIcon, PlusIcon, MagnifyingGlassIcon, ServerStackIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { backendApi } from '../services/api';
import type { Backend } from '../types/models';

/** sessionStorage key set by /backends/new when returning to a form */
const SS_PENDING_BACKEND = 'pendingBackendId';

interface BackendSelectorProps {
  value: string | null;
  onChange: (backendId: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

export default function BackendSelector({ value, onChange, placeholder, disabled }: BackendSelectorProps) {
  const { t } = useTranslation('backends');
  const navigate = useNavigate();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  const { data: backends } = useQuery<Backend[]>({
    queryKey: ['backends'],
    queryFn: () => backendApi.list().then((r: AxiosResponse) => r.data),
  });

  // The dropdown list hides ephemeral backends (one-off iDRAC/IPMI endpoints),
  // but a service may already reference one. When the current value is missing
  // from the list, fetch it on its own so the field still shows the real host.
  const inList = !value || !!backends?.some((b) => b.id === value);
  const { data: fallbackSelected } = useQuery<Backend>({
    queryKey: ['backend', value],
    queryFn: () => backendApi.get(value as string).then((r: AxiosResponse) => r.data),
    enabled: !!value && !!backends && !inList,
  });

  // If /backends/new just created a backend and we're empty, claim it.
  useEffect(() => {
    if (value) return;
    const pending = sessionStorage.getItem(SS_PENDING_BACKEND);
    if (pending) {
      sessionStorage.removeItem(SS_PENDING_BACKEND);
      onChange(pending);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const selected = backends?.find((b) => b.id === value) || fallbackSelected;

  const openCreate = () => {
    const returnTo = location.pathname + location.search;
    navigate(`/backends/new?returnTo=${encodeURIComponent(returnTo)}`);
  };

  return (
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
            {selected.ephemeral && (
              <span className="flex-shrink-0 text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                {t('selector.ephemeralBadge', 'temp')}
              </span>
            )}
          </div>
        ) : (
          <span className="text-gray-400">{placeholder || t('selector.placeholder')}</span>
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
                placeholder={t('selector.searchPlaceholder')}
                className="w-full pl-8 pr-2 py-1.5 bg-gray-900 border border-gray-700 rounded text-white text-sm focus:outline-none focus:border-primary-500"
                // eslint-disable-next-line jsx-a11y/no-autofocus -- popover opened by user action, focus is expected
                autoFocus
              />
            </div>
          </div>
          <div className="overflow-y-auto flex-1">
            {filtered.length === 0 ? (
              <div className="p-6 text-center">
                <ServerStackIcon className="h-8 w-8 text-gray-600 mx-auto mb-2" />
                <p className="text-sm text-gray-400 mb-3">
                  {search ? t('selector.noMatch', { search }) : t('selector.empty')}
                </p>
                <button
                  type="button"
                  onClick={openCreate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 hover:bg-primary-500 rounded-lg text-white text-sm"
                >
                  <PlusIcon className="h-4 w-4" />
                  {t('selector.createInline')}
                </button>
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
            onClick={openCreate}
            className="flex items-center justify-center gap-2 px-3 py-3 border-t border-gray-700 bg-primary-500/10 hover:bg-primary-500/20 text-sm font-medium text-primary-300 hover:text-primary-200 transition-colors"
          >
            <PlusIcon className="h-4 w-4" />
            {t('selector.createNew')}
          </button>
        </div>
      )}
    </div>
  );
}
