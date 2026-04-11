import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { PlusIcon, ServerStackIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { backendApi } from '../services/api';
import type { Backend } from '../types/models';
import { formatDate } from '../utils/formatDate';
import Gate from '../components/Gate';

export default function Backends() {
  const { t } = useTranslation(['backends', 'common']);
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'reachable' | 'unreachable' | 'unused'>('all');
  const [tagFilter, setTagFilter] = useState('');

  const { data: backends, isLoading } = useQuery<Backend[]>({
    queryKey: ['backends'],
    queryFn: () => backendApi.list().then((r: AxiosResponse) => r.data),
  });

  const allTags = useMemo(() => {
    const s = new Set<string>();
    backends?.forEach((b) => b.tags?.forEach((tag) => s.add(tag)));
    return Array.from(s).sort();
  }, [backends]);

  const filtered = useMemo(() => {
    if (!backends) return [];
    return backends.filter((b) => {
      if (search) {
        const q = search.toLowerCase();
        if (!b.name.toLowerCase().includes(q) && !b.host.toLowerCase().includes(q)) return false;
      }
      if (tagFilter && !b.tags?.includes(tagFilter)) return false;
      if (statusFilter === 'reachable' && !b.reachable) return false;
      if (statusFilter === 'unreachable' && b.reachable) return false;
      if (statusFilter === 'unused' && (b._count?.services || 0) > 0) return false;
      return true;
    });
  }, [backends, search, statusFilter, tagFilter]);

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-content-primary">{t('backends:title')}</h1>
          <p className="text-content-secondary mt-1">{t('backends:subtitle')}</p>
        </div>
        <Gate permission="backends:write">
          <button onClick={() => navigate('/backends/new')}
            className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white">
            <PlusIcon className="h-5 w-5 mr-2" />
            {t('backends:addBackend')}
          </button>
        </Gate>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-6">
        <div className="relative flex-1 max-w-md">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-content-muted" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder={t('backends:searchPlaceholder')}
            className="w-full pl-10 pr-4 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary focus:outline-none focus:border-primary-500" />
        </div>
        <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}
          className="px-4 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary focus:outline-none focus:border-primary-500">
          <option value="">{t('backends:filters.allTags')}</option>
          {allTags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="px-4 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary focus:outline-none focus:border-primary-500">
          <option value="all">{t('backends:filters.all')}</option>
          <option value="reachable">{t('backends:filters.reachable')}</option>
          <option value="unreachable">{t('backends:filters.unreachable')}</option>
          <option value="unused">{t('backends:filters.unused')}</option>
        </select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((b) => {
            const usageCount = b._count?.services || 0;
            const isUnused = usageCount === 0;
            return (
              <div key={b.id}
                className={`bg-surface-secondary rounded-xl p-6 border transition-colors cursor-pointer hover:border-border-secondary ${
                  b.reachable ? 'border-green-500/30' : 'border-red-500/30'
                }`}
                onClick={() => navigate(`/backends/${b.id}`)}>
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-start gap-4">
                    <div className={`p-3 rounded-lg relative ${b.reachable ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
                      <ServerStackIcon className={`h-6 w-6 ${b.reachable ? 'text-green-400' : 'text-red-400'}`} />
                      <span className={`absolute -top-1 -right-1 w-3 h-3 rounded-full border-2 border-surface-secondary ${b.reachable ? 'bg-green-400' : 'bg-red-400'}`} />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-content-primary">{b.name}</h3>
                      <p className="text-xs font-mono text-content-muted mt-1">{b.host}</p>
                    </div>
                  </div>
                  {isUnused && (
                    <span className="text-xs px-2 py-0.5 rounded bg-yellow-500/20 text-yellow-400">{t('backends:unused')}</span>
                  )}
                </div>
                {b.tags && b.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-3">
                    {b.tags.map((tag) => (
                      <span key={tag} className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{tag}</span>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-3 gap-4 text-sm">
                  <div>
                    <p className="text-xs text-content-muted">{t('nav:services', 'Services')}</p>
                    <p className="text-content-primary mt-0.5">{usageCount}</p>
                  </div>
                  <div>
                    <p className="text-xs text-content-muted">{t('common:time.lastChecked')}</p>
                    <p className="text-content-primary mt-0.5">
                      {b.lastCheckedAt ? formatDate(b.lastCheckedAt) : t('common:time.never')}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-content-muted">{t('common:time.created')}</p>
                    <p className="text-content-primary mt-0.5">{formatDate(b.createdAt)}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="text-center py-12 bg-surface-secondary rounded-xl border border-border">
          <ServerStackIcon className="h-12 w-12 text-content-muted mx-auto mb-4" />
          <p className="text-content-secondary">{t('backends:noBackends')}</p>
          <Gate permission="backends:write">
            <button onClick={() => navigate('/backends/new')} className="mt-4 text-primary-400 hover:text-primary-300">
              {t('backends:createFirst')}
            </button>
          </Gate>
        </div>
      )}
    </div>
  );
}
