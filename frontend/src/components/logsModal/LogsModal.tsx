// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect, useRef, useMemo, useCallback, type UIEvent } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import type { TraefikInstance } from '../../types/models';
import type { LogEntry, LogFilter } from './LogUtils';
import { parseLogLevel, parseTimestamp, computeStats, filterLogs } from './LogUtils';
import LogToolbar from './LogToolbar';
import LogViewer from './LogViewer';

import { apiUrl } from '../../services/apiBase';
import { copyText } from '../../lib/clipboard';

/** Maximum number of log entries retained in memory. */
const MAX_LOG_ENTRIES = 1000;

interface RawLogData {
  type: 'stdout' | 'stderr' | 'error';
  message: string;
}

interface LogsModalProps {
  instance: TraefikInstance;
  onClose: () => void;
}

export default function LogsModal({ instance, onClose }: LogsModalProps) {
  const { t } = useTranslation(['containers']);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isStreaming, setIsStreaming] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [filter, setFilter] = useState<LogFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showLineNumbers, setShowLineNumbers] = useState(true);
  const [wrapLines, setWrapLines] = useState(true);

  const logsEndRef = useRef<HTMLDivElement>(null);
  const logsContainerRef = useRef<HTMLDivElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // --- Keyboard shortcuts ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        if (searchQuery) {
          setSearchQuery('');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchQuery, onClose]);

  // --- Build a LogEntry from raw data ---
  const buildLogEntry = useCallback((data: RawLogData, idPrefix: string, idx?: number): LogEntry => {
    const suffix = idx !== undefined ? String(idx) : `${Date.now()}-${Math.random()}`;
    return {
      ...data,
      id: `${idPrefix}-${suffix}`,
      level: data.type === 'stderr' ? 'error' : parseLogLevel(data.message),
      timestamp: parseTimestamp(data.message),
    };
  }, []);

  // --- Load initial logs ---
  const loadInitialLogs = useCallback(async () => {
    try {
      const response = await fetch(
        apiUrl(`/traefik/instances/${instance.id}/logs?tail=500`),
        { credentials: 'include' }
      );
      if (response.ok) {
        const data: RawLogData[] = await response.json();
        setLogs(data.map((log, idx) => buildLogEntry(log, 'initial', idx)));
      }
    } catch (error) {
      console.error('[LogsModal] Failed to load logs:', error);
    }
  }, [instance.id, buildLogEntry]);

  // --- SSE streaming ---
  const startStream = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    const eventSource = new EventSource(
      apiUrl(`/traefik/instances/${instance.id}/logs/stream`),
      { withCredentials: true }
    );

    eventSource.onmessage = (event: MessageEvent) => {
      try {
        const data: RawLogData = JSON.parse(event.data);
        if (data.type === 'stdout' || data.type === 'stderr') {
          const newLog = buildLogEntry(data, 'stream');
          setLogs(prev => [...prev.slice(-MAX_LOG_ENTRIES), newLog]);
        } else if (data.type === 'error') {
          setLogs(prev => [
            ...prev,
            {
              type: 'error' as const,
              level: 'error' as const,
              message: t('containers:logs.streamError', { message: data.message }),
              id: `error-${Date.now()}`,
              timestamp: null,
            },
          ]);
        }
      } catch (e) {
        console.error('[LogsModal] Failed to parse log event:', e);
      }
    };

    eventSource.onerror = () => {
      setIsStreaming(false);
      eventSource.close();
    };

    eventSourceRef.current = eventSource;
  }, [instance.id, buildLogEntry, t]);

  // Load initial logs on mount, clean up EventSource on unmount
  useEffect(() => {
    loadInitialLogs();
    return () => {
      eventSourceRef.current?.close();
    };
  }, [loadInitialLogs]);

  // Start/stop streaming based on isStreaming flag
  useEffect(() => {
    if (isStreaming) {
      startStream();
    } else {
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
    }
    return () => {
      eventSourceRef.current?.close();
    };
  }, [isStreaming, startStream]);

  // Auto-scroll when new logs arrive
  useEffect(() => {
    if (autoScroll && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, autoScroll]);

  // --- Derived data ---
  const filteredLogs = useMemo(
    () => filterLogs(logs, filter, searchQuery),
    [logs, filter, searchQuery]
  );

  const stats = useMemo(() => computeStats(logs), [logs]);

  // --- Handlers ---
  const handleScroll = useCallback((_e: UIEvent<HTMLDivElement>) => {
    if (logsContainerRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = logsContainerRef.current;
      const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
      setAutoScroll(isAtBottom);
    }
  }, []);

  const scrollToBottom = useCallback(() => {
    setAutoScroll(true);
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const copyLogs = useCallback(() => copyText(filteredLogs.map(l => l.message).join('\n'), t('containers:logs.copied')), [filteredLogs, t]);

  const downloadLogs = useCallback(() => {
    const text = filteredLogs.map(l => l.message).join('\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${instance.containerName}-logs-${new Date().toISOString().slice(0, 10)}.log`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t('containers:logs.downloaded'));
  }, [filteredLogs, instance.containerName, t]);

  const clearLogs = useCallback(() => setLogs([]), []);

  // --- Render ---
  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
      <div className="bg-surface-primary rounded-xl w-full max-w-7xl h-[90vh] border border-border flex flex-col shadow-2xl">
        <LogToolbar
          instanceName={instance.name}
          containerName={instance.containerName}
          instanceStatus={instance.status}
          stats={stats}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchInputRef={searchInputRef}
          filter={filter}
          onFilterChange={setFilter}
          isStreaming={isStreaming}
          onToggleStreaming={() => setIsStreaming(prev => !prev)}
          onReload={loadInitialLogs}
          onCopy={copyLogs}
          onDownload={downloadLogs}
          onClear={clearLogs}
          onClose={onClose}
        />

        <LogViewer
          filteredLogs={filteredLogs}
          totalCount={logs.length}
          searchQuery={searchQuery}
          instanceStatus={instance.status}
          showLineNumbers={showLineNumbers}
          wrapLines={wrapLines}
          autoScroll={autoScroll}
          isStreaming={isStreaming}
          logsContainerRef={logsContainerRef}
          logsEndRef={logsEndRef}
          onScroll={handleScroll}
          onScrollToBottom={scrollToBottom}
          onToggleLineNumbers={setShowLineNumbers}
          onToggleWrapLines={setWrapLines}
        />
      </div>
    </div>
  );
}
