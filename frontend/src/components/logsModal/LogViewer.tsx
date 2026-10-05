// SPDX-License-Identifier: AGPL-3.0-or-later
import { type RefObject, type UIEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PauseIcon,
  MagnifyingGlassIcon,
  ChevronDoubleDownIcon,
} from '@heroicons/react/24/outline';
import type { LogEntry } from './LogUtils';
import { formatTime, getLevelStyles } from './LogUtils';
import type { TraefikStatus } from '../../types/models';
import { parseAnsi } from '../../utils/ansiToHtml';

// --- AnsiLine sub-component: parses ANSI codes and applies search highlighting ---

interface AnsiLineProps {
  text: string;
  searchQuery: string;
}

function highlightSearch(text: string, query: string) {
  if (!query) return <>{text}</>;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === query.toLowerCase() ? (
          <mark key={i} className="bg-yellow-500/40 text-yellow-200 px-0.5 rounded">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

function AnsiLine({ text, searchQuery }: AnsiLineProps) {
  const segments = parseAnsi(text);

  return (
    <span>
      {segments.map((seg, i) => (
        <span key={i} className={seg.className || undefined}>
          {highlightSearch(seg.text, searchQuery)}
        </span>
      ))}
    </span>
  );
}

// --- LogViewer component ---

interface LogViewerProps {
  filteredLogs: LogEntry[];
  totalCount: number;
  searchQuery: string;
  instanceStatus: TraefikStatus;
  showLineNumbers: boolean;
  wrapLines: boolean;
  autoScroll: boolean;
  isStreaming: boolean;
  logsContainerRef: RefObject<HTMLDivElement | null>;
  logsEndRef: RefObject<HTMLDivElement | null>;
  onScroll: (e: UIEvent<HTMLDivElement>) => void;
  onScrollToBottom: () => void;
  onToggleLineNumbers: (checked: boolean) => void;
  onToggleWrapLines: (checked: boolean) => void;
}

export default function LogViewer({
  filteredLogs,
  totalCount,
  searchQuery,
  instanceStatus,
  showLineNumbers,
  wrapLines,
  autoScroll,
  isStreaming,
  logsContainerRef,
  logsEndRef,
  onScroll,
  onScrollToBottom,
  onToggleLineNumbers,
  onToggleWrapLines,
}: LogViewerProps) {
  const { t } = useTranslation(['containers']);
  return (
    <>
      {/* Log lines */}
      <div
        ref={logsContainerRef}
        onScroll={onScroll}
        className="flex-1 overflow-y-auto overflow-x-auto bg-surface-primary font-mono text-sm"
      >
        {filteredLogs.length === 0 ? (
          <EmptyState instanceStatus={instanceStatus} searchQuery={searchQuery} />
        ) : (
          <table className="w-full">
            <tbody>
              {filteredLogs.map((log, idx) => {
                const styles = getLevelStyles(log.level, log.type);
                const time = formatTime(log.timestamp);

                return (
                  <tr
                    key={log.id}
                    className={`${styles.bg} hover:bg-white/5 group border-l-2 ${styles.border}`}
                  >
                    {showLineNumbers && (
                      <td className="py-0.5 px-3 text-right text-content-muted select-none w-12 text-xs">
                        {idx + 1}
                      </td>
                    )}
                    {time && (
                      <td className="py-0.5 px-2 text-content-muted select-none w-20 text-xs whitespace-nowrap">
                        {time}
                      </td>
                    )}
                    <td className={`py-0.5 px-3 ${styles.text} ${wrapLines ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'}`}>
                      <AnsiLine text={log.message} searchQuery={searchQuery} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <div ref={logsEndRef} />
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-4 py-2 border-t border-border bg-surface-secondary/50 text-xs">
        <div className="flex items-center gap-4">
          <span className="text-content-secondary">
            {t('containers:logs.countOf', { filtered: filteredLogs.length, total: totalCount })}
            {searchQuery && ` ${t('containers:logs.matching', { query: searchQuery })}`}
          </span>
          {isStreaming && (
            <span className="flex items-center gap-1.5 text-green-400">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              {t('containers:logs.live')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-4">
          <label className="flex items-center gap-1.5 text-content-secondary cursor-pointer hover:text-content-primary">
            <input
              type="checkbox"
              checked={showLineNumbers}
              onChange={(e) => onToggleLineNumbers(e.target.checked)}
              className="rounded bg-surface-tertiary border-border-secondary text-primary-500 focus:ring-primary-500"
            />
            {t('containers:logs.lineNumbers')}
          </label>
          <label className="flex items-center gap-1.5 text-content-secondary cursor-pointer hover:text-content-primary">
            <input
              type="checkbox"
              checked={wrapLines}
              onChange={(e) => onToggleWrapLines(e.target.checked)}
              className="rounded bg-surface-tertiary border-border-secondary text-primary-500 focus:ring-primary-500"
            />
            {t('containers:logs.wrapLines')}
          </label>

          {!autoScroll && (
            <button
              onClick={onScrollToBottom}
              className="flex items-center gap-1 px-2 py-1 bg-primary-600 text-white rounded hover:bg-primary-500 transition-colors"
            >
              <ChevronDoubleDownIcon className="h-3 w-3" />
              {t('containers:logs.scrollToBottom')}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

// --- Empty state sub-component ---

interface EmptyStateProps {
  instanceStatus: TraefikStatus;
  searchQuery: string;
}

function EmptyState({ instanceStatus, searchQuery }: EmptyStateProps) {
  const { t } = useTranslation(['containers']);
  if (instanceStatus !== 'RUNNING') {
    return (
      <div className="flex flex-col items-center justify-center h-full text-content-muted">
        <div className="w-16 h-16 mb-4 rounded-full bg-surface-secondary flex items-center justify-center">
          <PauseIcon className="h-8 w-8" />
        </div>
        <p className="text-lg font-medium text-content-secondary">{t('containers:logs.notRunning')}</p>
        <p className="text-sm">{t('containers:logs.notRunningHint')}</p>
      </div>
    );
  }

  if (searchQuery) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-content-muted">
        <MagnifyingGlassIcon className="h-12 w-12 mb-4 text-content-muted" />
        <p className="text-lg font-medium text-content-secondary">{t('containers:logs.noMatches')}</p>
        <p className="text-sm">{t('containers:logs.noMatchesHint')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center h-full text-content-muted">
      <div className="w-16 h-16 mb-4 rounded-full bg-surface-secondary flex items-center justify-center">
        <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse" />
      </div>
      <p className="text-lg font-medium text-content-secondary">{t('containers:logs.waiting')}</p>
      <p className="text-sm">{t('containers:logs.waitingHint')}</p>
    </div>
  );
}
