// SPDX-License-Identifier: AGPL-3.0-or-later
import { type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  XMarkIcon,
  ArrowPathIcon,
  PauseIcon,
  PlayIcon,
  TrashIcon,
  MagnifyingGlassIcon,
  ArrowDownTrayIcon,
  DocumentDuplicateIcon,
  FunnelIcon,
} from '@heroicons/react/24/outline';
import type { LogFilter, LogStats } from './LogUtils';
import type { TraefikStatus } from '../../types/models';

interface LogToolbarProps {
  instanceName: string;
  containerName: string;
  instanceStatus: TraefikStatus;
  stats: LogStats;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  filter: LogFilter;
  onFilterChange: (filter: LogFilter) => void;
  isStreaming: boolean;
  onToggleStreaming: () => void;
  onReload: () => void;
  onCopy: () => void;
  onDownload: () => void;
  onClear: () => void;
  onClose: () => void;
}

export default function LogToolbar({
  instanceName,
  containerName,
  instanceStatus,
  stats,
  searchQuery,
  onSearchChange,
  searchInputRef,
  filter,
  onFilterChange,
  isStreaming,
  onToggleStreaming,
  onReload,
  onCopy,
  onDownload,
  onClear,
  onClose,
}: LogToolbarProps) {
  const { t } = useTranslation(['containers', 'common']);
  return (
    <div className="flex items-center justify-between p-4 border-b border-border bg-surface-secondary/50">
      <div className="flex items-center gap-4">
        <div>
          <h2 className="text-lg font-semibold text-content-primary flex items-center gap-2">
            {instanceName}
            <span className={`text-xs px-2 py-0.5 rounded-full ${
              instanceStatus === 'RUNNING'
                ? 'bg-success-bg text-green-400'
                : 'bg-neutral-bg text-content-secondary'
            }`}>
              {instanceStatus}
            </span>
          </h2>
          <p className="text-xs text-content-muted font-mono">{containerName}</p>
        </div>

        {/* Stats */}
        <div className="flex items-center gap-3 text-xs">
          <span className="text-content-secondary">{t('containers:logs.linesCount', { count: stats.total })}</span>
          {stats.errors > 0 && (
            <span className="text-red-400">{t('containers:logs.errorsCount', { count: stats.errors })}</span>
          )}
          {stats.warnings > 0 && (
            <span className="text-yellow-400">{t('containers:logs.warningsCount', { count: stats.warnings })}</span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {/* Search */}
        <div className="relative">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-content-muted" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('containers:logs.searchShortcut')}
            className="pl-9 pr-3 py-1.5 w-48 bg-surface-secondary border border-border-secondary rounded-lg text-sm text-content-primary placeholder-gray-500 focus:outline-none focus:border-primary-500 focus:w-64 transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-content-muted hover:text-content-primary"
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filter dropdown */}
        <div className="relative">
          <select
            value={filter}
            onChange={(e) => onFilterChange(e.target.value as LogFilter)}
            className="appearance-none pl-8 pr-8 py-1.5 bg-surface-secondary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500"
          >
            <option value="all">{t('common:all')}</option>
            <option value="stdout">Stdout</option>
            <option value="stderr">Stderr</option>
            <option value="error">{t('containers:logs.errorsFilter')}</option>
            <option value="warn">{t('containers:logs.warningsFilter')}</option>
          </select>
          <FunnelIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-content-muted pointer-events-none" />
        </div>

        <div className="w-px h-6 bg-surface-tertiary" />

        {/* Stream toggle */}
        <button
          onClick={onToggleStreaming}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
            isStreaming
              ? 'bg-success-bg text-green-400 hover:bg-green-500/30'
              : 'bg-surface-tertiary text-content-secondary hover:bg-border-secondary'
          }`}
          title={isStreaming ? t('containers:logs.pauseStream') : t('containers:logs.resumeStream')}
        >
          {isStreaming ? (
            <>
              <PauseIcon className="h-4 w-4" />
              <span>{t('containers:logs.pause')}</span>
            </>
          ) : (
            <>
              <PlayIcon className="h-4 w-4" />
              <span>{t('containers:logs.resume')}</span>
            </>
          )}
        </button>

        {/* Refresh */}
        <button
          onClick={onReload}
          className="p-2 bg-surface-tertiary text-content-secondary rounded-lg hover:bg-border-secondary hover:text-content-primary transition-colors"
          title={t('containers:logs.reload')}
        >
          <ArrowPathIcon className="h-4 w-4" />
        </button>

        {/* Copy */}
        <button
          onClick={onCopy}
          className="p-2 bg-surface-tertiary text-content-secondary rounded-lg hover:bg-border-secondary hover:text-content-primary transition-colors"
          title={t('containers:logs.copy')}
        >
          <DocumentDuplicateIcon className="h-4 w-4" />
        </button>

        {/* Download */}
        <button
          onClick={onDownload}
          className="p-2 bg-surface-tertiary text-content-secondary rounded-lg hover:bg-border-secondary hover:text-content-primary transition-colors"
          title={t('containers:logs.download')}
        >
          <ArrowDownTrayIcon className="h-4 w-4" />
        </button>

        {/* Clear */}
        <button
          onClick={onClear}
          className="p-2 bg-surface-tertiary text-content-secondary rounded-lg hover:bg-border-secondary hover:text-content-primary transition-colors"
          title={t('containers:logs.clear')}
        >
          <TrashIcon className="h-4 w-4" />
        </button>

        <div className="w-px h-6 bg-surface-tertiary" />

        {/* Close */}
        <button
          onClick={onClose}
          className="p-2 text-content-secondary hover:text-content-primary transition-colors"
          title={t('containers:logs.closeEsc')}
        >
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
