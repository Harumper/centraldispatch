// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect, useRef, useMemo, useCallback, type UIEvent } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { parseAnsi } from '../../utils/ansiToHtml';
import {
  ChevronDoubleDownIcon,
} from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../types/models';
import type { LogEntry, LogFilter } from '../../components/logsModal/LogUtils';
import {
  parseLogLevel,
  parseTimestamp,
  computeStats,
  filterLogs,
  formatTime,
  getLevelStyles,
} from '../../components/logsModal/LogUtils';

import { apiUrl } from '../../services/apiBase';
import LogsSectionToolbar from './LogsSectionToolbar';
import { copyText } from '../../lib/clipboard';

interface LogsSectionProps {
  instance: TraefikInstance;
}

interface RawLogData {
  type: 'stdout' | 'stderr' | 'error';
  message: string;
}

export default function LogsSection({ instance }: LogsSectionProps) {
  const { t } = useTranslation(['containers']);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [tailLines, setTailLines] = useState<number>(500);
  const [isStreaming, setIsStreaming] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [filter, setFilter] = useState<LogFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const logsEndRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const buildLogEntry = useCallback((data: RawLogData, prefix: string, idx?: number): LogEntry => {
    const suffix = idx !== undefined ? String(idx) : `${Date.now()}-${Math.random()}`;
    return {
      ...data,
      id: `${prefix}-${suffix}`,
      level: data.type === 'stderr' ? 'error' : parseLogLevel(data.message),
      timestamp: parseTimestamp(data.message),
    };
  }, []);

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(
        apiUrl(`/traefik/instances/${instance.id}/logs?tail=${tailLines}`),
        { credentials: 'include' }
      );
      if (res.ok) {
        const data: RawLogData[] = await res.json();
        setLogs(data.map((log, idx) => buildLogEntry(log, 'initial', idx)));
      }
    } catch (error) {
      console.error('[LogsSection] Failed to load logs:', error);
      toast.error(t('containers:logs.loadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [instance.id, tailLines, buildLogEntry, t]);

  const startStream = useCallback(() => {
    eventSourceRef.current?.close();
    const es = new EventSource(
      apiUrl(`/traefik/instances/${instance.id}/logs/stream`),
      { withCredentials: true }
    );
    es.onmessage = (event: MessageEvent) => {
      try {
        const data: RawLogData = JSON.parse(event.data);
        if (data.type === 'stdout' || data.type === 'stderr') {
          setLogs(prev => [...prev.slice(-1000), buildLogEntry(data, 'stream')]);
        }
      } catch (e) {
        console.error('[LogsSection] Failed to parse log event:', e);
      }
    };
    es.onerror = () => {
      setIsStreaming(false);
      es.close();
    };
    eventSourceRef.current = es;
  }, [instance.id, buildLogEntry]);

  // Load logs on mount and when tailLines changes
  useEffect(() => {
    loadLogs();
    return () => { eventSourceRef.current?.close(); };
  }, [loadLogs]);

  // Manage streaming
  useEffect(() => {
    if (isStreaming) {
      startStream();
    } else {
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
    }
    return () => { eventSourceRef.current?.close(); };
  }, [isStreaming, startStream]);

  // Auto-scroll
  useEffect(() => {
    if (autoScroll && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, autoScroll]);

  const filteredLogs = useMemo(() => filterLogs(logs, filter, searchQuery), [logs, filter, searchQuery]);
  const stats = useMemo(() => computeStats(logs), [logs]);

  const handleScroll = useCallback((_e: UIEvent<HTMLDivElement>) => {
    if (containerRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = containerRef.current;
      setAutoScroll(scrollHeight - scrollTop - clientHeight < 50);
    }
  }, []);

  const getLogsText = useCallback(() => filteredLogs.map(l => l.message).join('\n'), [filteredLogs]);
  const copyLogs = useCallback(() => copyText(getLogsText(), t('containers:logs.copied')), [getLogsText, t]);
  const downloadLogs = useCallback(() => {
    const blob = new Blob([getLogsText()], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${instance.containerName}-logs-${new Date().toISOString().slice(0, 10)}.log`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t('containers:logs.downloaded'));
  }, [getLogsText, instance.containerName, t]);

  return (
    // Fills the detail card (DetailLayout `fill`), floor in rem — no fixed height any more
    <div className="flex flex-col flex-1 min-h-[24rem] -m-8 rounded-xl overflow-hidden" data-testid="logs-viewer">
      <LogsSectionToolbar
        tailLines={tailLines} setTailLines={setTailLines} filter={filter} setFilter={setFilter}
        searchQuery={searchQuery} setSearchQuery={setSearchQuery} stats={stats}
        isStreaming={isStreaming} onToggleStream={() => setIsStreaming(prev => !prev)}
        isLoading={isLoading} onRefresh={loadLogs} onCopy={copyLogs} onDownload={downloadLogs} />

      {/* Log content */}
      <div ref={containerRef} onScroll={handleScroll} className="flex-1 overflow-y-auto overflow-x-auto bg-gray-950 font-mono text-sm">
        {isLoading && logs.length === 0 ? (
          <div className="flex justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-content-muted">
            <p className="text-lg font-medium text-content-secondary">
              {instance.status !== 'RUNNING' ? t('containers:logs.notRunning') : searchQuery ? t('containers:logs.noMatches') : t('containers:logs.waiting')}
            </p>
            <p className="text-sm mt-1">
              {instance.status !== 'RUNNING' ? t('containers:logs.notRunningHint') : searchQuery ? t('containers:logs.noMatchesHint') : t('containers:logs.waitingHint')}
            </p>
          </div>
        ) : (
          <table className="w-full">
            <tbody>
              {filteredLogs.map((log, idx) => {
                const styles = getLevelStyles(log.level, log.type);
                const time = formatTime(log.timestamp);
                return (
                  <tr key={log.id} className={`${styles.bg} hover:bg-white/5 border-l-2 ${styles.border}`}>
                    <td className="py-0.5 px-3 text-right text-content-muted select-none w-12 text-xs">{idx + 1}</td>
                    {time && <td className="py-0.5 px-2 text-content-muted select-none w-20 text-xs whitespace-nowrap">{time}</td>}
                    <td className={`py-0.5 px-3 ${styles.text} whitespace-pre-wrap break-all`}>
                      {parseAnsi(log.message).map((seg, j) => (
                        <span key={j} className={seg.className || undefined}>{seg.text}</span>
                      ))}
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
        <span className="text-content-secondary">
          {t('containers:logs.countOf', { filtered: filteredLogs.length, total: logs.length })}
          {searchQuery && ` ${t('containers:logs.matching', { query: searchQuery })}`}
        </span>
        <div className="flex items-center gap-3">
          {isStreaming && (
            <span className="flex items-center gap-1.5 text-green-400">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" /> {t('containers:logs.live')}
            </span>
          )}
          {!autoScroll && (
            <button
              onClick={() => { setAutoScroll(true); logsEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }}
              className="flex items-center gap-1 px-2 py-1 bg-primary-700 text-white rounded hover:bg-primary-800 transition-colors"
            >
              <ChevronDoubleDownIcon className="h-3 w-3" /> {t('containers:logs.scrollToBottom')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
