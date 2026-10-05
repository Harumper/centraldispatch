// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Toolbar of the instance Logs tab (Q3): tail/filter/search selectors, stats and the
 * stream/refresh/copy/download buttons. Presentational — streaming state and log data
 * stay in LogsSection. (Shares look-alike pieces with logsModal: mutualisation is Q4.)
 */
import { useTranslation } from 'react-i18next';
import { FunnelIcon, MagnifyingGlassIcon, XMarkIcon, PauseIcon, PlayIcon, ArrowPathIcon, DocumentDuplicateIcon, ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import type { LogFilter, LogStats } from '../../components/logsModal/LogUtils';

const TAIL_OPTIONS = [100, 500, 1000] as const;

interface Props {
  tailLines: number;
  setTailLines: (n: number) => void;
  filter: LogFilter;
  setFilter: (f: LogFilter) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  stats: LogStats;
  isStreaming: boolean;
  onToggleStream: () => void;
  isLoading: boolean;
  onRefresh: () => void;
  onCopy: () => void;
  onDownload: () => void;
}

export default function LogsSectionToolbar({ tailLines, setTailLines, filter, setFilter, searchQuery, setSearchQuery, stats, isStreaming, onToggleStream, isLoading, onRefresh, onCopy, onDownload }: Props) {
  const { t } = useTranslation(['containers', 'common']);
  return (
    <>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-surface-secondary border-b border-border">
        <div className="flex items-center gap-3">
          {/* Tail selector */}
          <label className="flex items-center gap-2 text-sm text-content-secondary">
            <span>{t('containers:logs.lines')}</span>
            <select
              value={tailLines}
              onChange={e => setTailLines(Number(e.target.value))}
              className="px-2 py-1 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500"
            >
              {TAIL_OPTIONS.map(n => (
                <option key={n} value={n}>{t('containers:logs.lastN', { count: n })}</option>
              ))}
            </select>
          </label>

          {/* Filter */}
          <div className="relative">
            <select
              value={filter}
              onChange={e => setFilter(e.target.value as LogFilter)}
              className="appearance-none pl-8 pr-6 py-1 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500"
            >
              <option value="all">{t('common:all')}</option>
              <option value="stdout">Stdout</option>
              <option value="stderr">Stderr</option>
              <option value="error">{t('containers:logs.errorsFilter')}</option>
              <option value="warn">{t('containers:logs.warningsFilter')}</option>
            </select>
            <FunnelIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-content-muted pointer-events-none" />
          </div>

          {/* Search */}
          <div className="relative">
            <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-content-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={t('common:search')}
              className="pl-8 pr-7 py-1 w-40 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary placeholder-gray-500 focus:outline-none focus:border-primary-500 focus:w-56 transition-all"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-content-muted hover:text-content-primary">
                <XMarkIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Stats */}
          <div className="flex items-center gap-2 text-xs text-content-muted">
            <span>{t('containers:logs.linesCount', { count: stats.total })}</span>
            {stats.errors > 0 && <span className="text-red-400">{t('containers:logs.errorsCount', { count: stats.errors })}</span>}
            {stats.warnings > 0 && <span className="text-yellow-400">{t('containers:logs.warningsCount', { count: stats.warnings })}</span>}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Stream toggle */}
          <button
            onClick={onToggleStream}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              isStreaming ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30' : 'bg-surface-tertiary text-content-secondary hover:bg-surface-tertiary'
            }`}
            title={isStreaming ? t('containers:logs.pauseStream') : t('containers:logs.resumeStream')}
          >
            {isStreaming ? <><PauseIcon className="h-4 w-4" /> {t('containers:logs.pause')}</> : <><PlayIcon className="h-4 w-4" /> {t('containers:logs.resume')}</>}
          </button>

          <button onClick={onRefresh} disabled={isLoading}
            className="p-2 bg-surface-tertiary text-content-secondary rounded-lg hover:bg-surface-tertiary hover:text-content-primary transition-colors disabled:opacity-50"
            title={t('containers:logs.reload')}>
            <ArrowPathIcon className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button onClick={onCopy}
            className="p-2 bg-surface-tertiary text-content-secondary rounded-lg hover:bg-surface-tertiary hover:text-content-primary transition-colors"
            title={t('containers:logs.copy')}>
            <DocumentDuplicateIcon className="h-4 w-4" />
          </button>

          <button onClick={onDownload}
            className="p-2 bg-surface-tertiary text-content-secondary rounded-lg hover:bg-surface-tertiary hover:text-content-primary transition-colors"
            title={t('containers:logs.download')}>
            <ArrowDownTrayIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

    </>
  );
}
