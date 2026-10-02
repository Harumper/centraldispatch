// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect, useRef, useMemo, useCallback, type UIEvent } from 'react';
import toast from 'react-hot-toast';
import { parseAnsi } from '../../utils/ansiToHtml';
import {
  ArrowPathIcon,
  ChevronDoubleDownIcon,
  DocumentDuplicateIcon,
  ArrowDownTrayIcon,
  PauseIcon,
  PlayIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
  FunnelIcon,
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

const API_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:23000`;
const TAIL_OPTIONS = [100, 500, 1000] as const;

interface LogsSectionProps {
  instance: TraefikInstance;
}

interface RawLogData {
  type: 'stdout' | 'stderr' | 'error';
  message: string;
}

export default function LogsSection({ instance }: LogsSectionProps) {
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
        `${API_URL}/api/traefik/instances/${instance.id}/logs?tail=${tailLines}`,
        { credentials: 'include' }
      );
      if (res.ok) {
        const data: RawLogData[] = await res.json();
        setLogs(data.map((log, idx) => buildLogEntry(log, 'initial', idx)));
      }
    } catch (error) {
      console.error('[LogsSection] Failed to load logs:', error);
      toast.error('Failed to load logs');
    } finally {
      setIsLoading(false);
    }
  }, [instance.id, tailLines, buildLogEntry]);

  const startStream = useCallback(() => {
    eventSourceRef.current?.close();
    const es = new EventSource(
      `${API_URL}/api/traefik/instances/${instance.id}/logs/stream`,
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
  const copyLogs = useCallback(async () => { await navigator.clipboard.writeText(getLogsText()); toast.success('Logs copied'); }, [getLogsText]);
  const downloadLogs = useCallback(() => {
    const blob = new Blob([getLogsText()], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${instance.containerName}-logs-${new Date().toISOString().slice(0, 10)}.log`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Logs downloaded');
  }, [getLogsText, instance.containerName]);

  return (
    <div className="flex flex-col h-[600px] -m-8 rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-surface-secondary border-b border-border">
        <div className="flex items-center gap-3">
          {/* Tail selector */}
          <label className="flex items-center gap-2 text-sm text-content-secondary">
            <span>Lines:</span>
            <select
              value={tailLines}
              onChange={e => setTailLines(Number(e.target.value))}
              className="px-2 py-1 bg-surface-tertiary border border-border-secondary rounded-lg text-sm text-content-primary focus:outline-none focus:border-primary-500"
            >
              {TAIL_OPTIONS.map(n => (
                <option key={n} value={n}>Last {n}</option>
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
              <option value="all">All</option>
              <option value="stdout">Stdout</option>
              <option value="stderr">Stderr</option>
              <option value="error">Errors</option>
              <option value="warn">Warnings</option>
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
              placeholder="Search..."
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
            <span>{stats.total} lines</span>
            {stats.errors > 0 && <span className="text-red-400">{stats.errors} errors</span>}
            {stats.warnings > 0 && <span className="text-yellow-400">{stats.warnings} warnings</span>}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Stream toggle */}
          <button
            onClick={() => setIsStreaming(prev => !prev)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              isStreaming ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30' : 'bg-surface-tertiary text-content-secondary hover:bg-surface-tertiary'
            }`}
            title={isStreaming ? 'Pause stream' : 'Resume stream'}
          >
            {isStreaming ? <><PauseIcon className="h-4 w-4" /> Pause</> : <><PlayIcon className="h-4 w-4" /> Resume</>}
          </button>

          <button onClick={loadLogs} disabled={isLoading}
            className="p-2 bg-surface-tertiary text-content-secondary rounded-lg hover:bg-surface-tertiary hover:text-content-primary transition-colors disabled:opacity-50"
            title="Refresh logs">
            <ArrowPathIcon className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button onClick={copyLogs}
            className="p-2 bg-surface-tertiary text-content-secondary rounded-lg hover:bg-surface-tertiary hover:text-content-primary transition-colors"
            title="Copy logs">
            <DocumentDuplicateIcon className="h-4 w-4" />
          </button>

          <button onClick={downloadLogs}
            className="p-2 bg-surface-tertiary text-content-secondary rounded-lg hover:bg-surface-tertiary hover:text-content-primary transition-colors"
            title="Download logs">
            <ArrowDownTrayIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Log content */}
      <div ref={containerRef} onScroll={handleScroll} className="flex-1 overflow-y-auto overflow-x-auto bg-gray-950 font-mono text-sm">
        {isLoading && logs.length === 0 ? (
          <div className="flex justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-content-muted">
            <p className="text-lg font-medium text-content-secondary">
              {instance.status !== 'RUNNING' ? 'Container not running' : searchQuery ? 'No matches found' : 'Waiting for logs...'}
            </p>
            <p className="text-sm mt-1">
              {instance.status !== 'RUNNING' ? 'Start the instance to see logs' : searchQuery ? 'Try a different search term' : 'Output will appear here'}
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
          {filteredLogs.length} / {logs.length} lines
          {searchQuery && ` matching "${searchQuery}"`}
        </span>
        <div className="flex items-center gap-3">
          {isStreaming && (
            <span className="flex items-center gap-1.5 text-green-400">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" /> Live
            </span>
          )}
          {!autoScroll && (
            <button
              onClick={() => { setAutoScroll(true); logsEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }}
              className="flex items-center gap-1 px-2 py-1 bg-primary-600 text-white rounded hover:bg-primary-500 transition-colors"
            >
              <ChevronDoubleDownIcon className="h-3 w-3" /> Scroll to bottom
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
