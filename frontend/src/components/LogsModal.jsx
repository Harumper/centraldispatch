import { useState, useEffect, useRef, useMemo } from 'react';
import {
  XMarkIcon,
  ArrowPathIcon,
  PauseIcon,
  PlayIcon,
  TrashIcon,
  MagnifyingGlassIcon,
  ArrowDownTrayIcon,
  DocumentDuplicateIcon,
  ChevronDoubleDownIcon,
  FunnelIcon,
} from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';

const API_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:23000`;

// Parse log level from message
const parseLogLevel = (message) => {
  const lowerMsg = message.toLowerCase();
  if (lowerMsg.includes('error') || lowerMsg.includes('fatal') || lowerMsg.includes('panic')) return 'error';
  if (lowerMsg.includes('warn') || lowerMsg.includes('warning')) return 'warn';
  if (lowerMsg.includes('debug') || lowerMsg.includes('trace')) return 'debug';
  if (lowerMsg.includes('info')) return 'info';
  return 'default';
};

// Parse timestamp from log message (common formats)
const parseTimestamp = (message) => {
  // ISO format: 2024-01-15T10:30:45Z or 2024-01-15T10:30:45.123Z
  const isoMatch = message.match(/(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)/);
  if (isoMatch) return isoMatch[1];

  // Unix timestamp with T separator
  const unixTMatch = message.match(/(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2})/);
  if (unixTMatch) return unixTMatch[1];

  // Traefik format: time="2024-01-15T10:30:45Z"
  const traefikMatch = message.match(/time="([^"]+)"/);
  if (traefikMatch) return traefikMatch[1];

  return null;
};

// Format timestamp for display
const formatTime = (timestamp) => {
  if (!timestamp) return '';
  try {
    const date = new Date(timestamp);
    if (isNaN(date.getTime())) return timestamp.substring(11, 19);
    return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
};

// Highlight search term in message (safe - no innerHTML)
const HighlightedText = ({ text, searchQuery }) => {
  if (!searchQuery) return <span>{text}</span>;

  const parts = text.split(new RegExp(`(${searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));

  return (
    <span>
      {parts.map((part, i) =>
        part.toLowerCase() === searchQuery.toLowerCase() ? (
          <mark key={i} className="bg-yellow-500/40 text-yellow-200 px-0.5 rounded">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </span>
  );
};

export default function LogsModal({ instance, onClose }) {
  const [logs, setLogs] = useState([]);
  const [isStreaming, setIsStreaming] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showLineNumbers, setShowLineNumbers] = useState(true);
  const [wrapLines, setWrapLines] = useState(true);
  const logsEndRef = useRef(null);
  const logsContainerRef = useRef(null);
  const eventSourceRef = useRef(null);
  const searchInputRef = useRef(null);

  // Keyboard shortcut for search
  useEffect(() => {
    const handleKeyDown = (e) => {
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

  // Load initial logs
  useEffect(() => {
    loadInitialLogs();
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, [instance.id]);

  // Start streaming
  useEffect(() => {
    if (isStreaming) {
      startStream();
    } else {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    }
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, [isStreaming, instance.id]);

  // Auto-scroll
  useEffect(() => {
    if (autoScroll && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, autoScroll]);

  const loadInitialLogs = async () => {
    try {
      const response = await fetch(`${API_URL}/api/traefik/instances/${instance.id}/logs?tail=500`, {
        credentials: 'include'
      });
      if (response.ok) {
        const data = await response.json();
        setLogs(data.map((log, idx) => ({
          ...log,
          id: `initial-${idx}`,
          level: log.type === 'stderr' ? 'error' : parseLogLevel(log.message),
          timestamp: parseTimestamp(log.message),
        })));
      }
    } catch (error) {
      console.error('Failed to load logs:', error);
    }
  };

  const startStream = () => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    const eventSource = new EventSource(
      `${API_URL}/api/traefik/instances/${instance.id}/logs/stream`,
      { withCredentials: true }
    );

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'stdout' || data.type === 'stderr') {
          const newLog = {
            ...data,
            id: `stream-${Date.now()}-${Math.random()}`,
            level: data.type === 'stderr' ? 'error' : parseLogLevel(data.message),
            timestamp: parseTimestamp(data.message),
          };
          setLogs(prev => [...prev.slice(-1000), newLog]);
        } else if (data.type === 'error') {
          setLogs(prev => [...prev, {
            type: 'error',
            level: 'error',
            message: `Stream error: ${data.message}`,
            id: `error-${Date.now()}`
          }]);
        }
      } catch (e) {
        console.error('Failed to parse log event:', e);
      }
    };

    eventSource.onerror = () => {
      setIsStreaming(false);
      eventSource.close();
    };

    eventSourceRef.current = eventSource;
  };

  const handleScroll = () => {
    if (logsContainerRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = logsContainerRef.current;
      const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
      setAutoScroll(isAtBottom);
    }
  };

  const scrollToBottom = () => {
    setAutoScroll(true);
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const clearLogs = () => setLogs([]);

  const copyLogs = async () => {
    const text = filteredLogs.map(l => l.message).join('\n');
    await navigator.clipboard.writeText(text);
    toast.success('Logs copied to clipboard');
  };

  const downloadLogs = () => {
    const text = filteredLogs.map(l => l.message).join('\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${instance.containerName}-logs-${new Date().toISOString().slice(0, 10)}.log`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Logs downloaded');
  };

  // Filter and search logs
  const filteredLogs = useMemo(() => {
    return logs.filter(log => {
      // Type filter
      if (filter === 'stdout' && log.type !== 'stdout') return false;
      if (filter === 'stderr' && log.type !== 'stderr') return false;
      if (filter === 'error' && log.level !== 'error') return false;
      if (filter === 'warn' && log.level !== 'warn') return false;

      // Search filter
      if (searchQuery) {
        return log.message.toLowerCase().includes(searchQuery.toLowerCase());
      }

      return true;
    });
  }, [logs, filter, searchQuery]);

  const getLevelStyles = (level, type) => {
    if (type === 'stderr' || level === 'error') {
      return { bg: 'bg-red-500/10', border: 'border-l-red-500', text: 'text-red-300' };
    }
    if (level === 'warn') {
      return { bg: 'bg-yellow-500/5', border: 'border-l-yellow-500', text: 'text-yellow-200' };
    }
    if (level === 'debug') {
      return { bg: '', border: 'border-l-gray-600', text: 'text-gray-500' };
    }
    return { bg: '', border: 'border-l-transparent', text: 'text-gray-300' };
  };

  // Stats
  const stats = useMemo(() => ({
    total: logs.length,
    errors: logs.filter(l => l.level === 'error' || l.type === 'stderr').length,
    warnings: logs.filter(l => l.level === 'warn').length,
  }), [logs]);

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-900 rounded-xl w-full max-w-7xl h-[90vh] border border-gray-700 flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-700 bg-gray-800/50">
          <div className="flex items-center gap-4">
            <div>
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                {instance.name}
                <span className={`text-xs px-2 py-0.5 rounded-full ${
                  instance.status === 'RUNNING'
                    ? 'bg-green-500/20 text-green-400'
                    : 'bg-gray-500/20 text-gray-400'
                }`}>
                  {instance.status}
                </span>
              </h2>
              <p className="text-xs text-gray-500 font-mono">{instance.containerName}</p>
            </div>

            {/* Stats */}
            <div className="flex items-center gap-3 text-xs">
              <span className="text-gray-400">{stats.total} lines</span>
              {stats.errors > 0 && (
                <span className="text-red-400">{stats.errors} errors</span>
              )}
              {stats.warnings > 0 && (
                <span className="text-yellow-400">{stats.warnings} warnings</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Search */}
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search... (Ctrl+F)"
                className="pl-9 pr-3 py-1.5 w-48 bg-gray-800 border border-gray-600 rounded-lg text-sm text-white placeholder-gray-500 focus:outline-none focus:border-primary-500 focus:w-64 transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white"
                >
                  <XMarkIcon className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Filter dropdown */}
            <div className="relative">
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="appearance-none pl-8 pr-8 py-1.5 bg-gray-800 border border-gray-600 rounded-lg text-sm text-white focus:outline-none focus:border-primary-500"
              >
                <option value="all">All</option>
                <option value="stdout">Stdout</option>
                <option value="stderr">Stderr</option>
                <option value="error">Errors</option>
                <option value="warn">Warnings</option>
              </select>
              <FunnelIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500 pointer-events-none" />
            </div>

            <div className="w-px h-6 bg-gray-700" />

            {/* Stream toggle */}
            <button
              onClick={() => setIsStreaming(!isStreaming)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                isStreaming
                  ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                  : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
              }`}
              title={isStreaming ? 'Pause stream' : 'Resume stream'}
            >
              {isStreaming ? (
                <>
                  <PauseIcon className="h-4 w-4" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <PlayIcon className="h-4 w-4" />
                  <span>Resume</span>
                </>
              )}
            </button>

            {/* Refresh */}
            <button
              onClick={loadInitialLogs}
              className="p-2 bg-gray-700 text-gray-400 rounded-lg hover:bg-gray-600 hover:text-white transition-colors"
              title="Reload logs"
            >
              <ArrowPathIcon className="h-4 w-4" />
            </button>

            {/* Copy */}
            <button
              onClick={copyLogs}
              className="p-2 bg-gray-700 text-gray-400 rounded-lg hover:bg-gray-600 hover:text-white transition-colors"
              title="Copy logs"
            >
              <DocumentDuplicateIcon className="h-4 w-4" />
            </button>

            {/* Download */}
            <button
              onClick={downloadLogs}
              className="p-2 bg-gray-700 text-gray-400 rounded-lg hover:bg-gray-600 hover:text-white transition-colors"
              title="Download logs"
            >
              <ArrowDownTrayIcon className="h-4 w-4" />
            </button>

            {/* Clear */}
            <button
              onClick={clearLogs}
              className="p-2 bg-gray-700 text-gray-400 rounded-lg hover:bg-gray-600 hover:text-white transition-colors"
              title="Clear logs"
            >
              <TrashIcon className="h-4 w-4" />
            </button>

            <div className="w-px h-6 bg-gray-700" />

            {/* Close */}
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-white transition-colors"
              title="Close (Esc)"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Logs container */}
        <div
          ref={logsContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto overflow-x-auto bg-gray-950 font-mono text-sm"
        >
          {filteredLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-500">
              {instance.status !== 'RUNNING' ? (
                <>
                  <div className="w-16 h-16 mb-4 rounded-full bg-gray-800 flex items-center justify-center">
                    <PauseIcon className="h-8 w-8" />
                  </div>
                  <p className="text-lg font-medium text-gray-400">Container not running</p>
                  <p className="text-sm">Start the instance to see logs</p>
                </>
              ) : searchQuery ? (
                <>
                  <MagnifyingGlassIcon className="h-12 w-12 mb-4 text-gray-600" />
                  <p className="text-lg font-medium text-gray-400">No matches found</p>
                  <p className="text-sm">Try a different search term</p>
                </>
              ) : (
                <>
                  <div className="w-16 h-16 mb-4 rounded-full bg-gray-800 flex items-center justify-center">
                    <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse" />
                  </div>
                  <p className="text-lg font-medium text-gray-400">Waiting for logs...</p>
                  <p className="text-sm">Output will appear here</p>
                </>
              )}
            </div>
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
                        <td className="py-0.5 px-3 text-right text-gray-600 select-none w-12 text-xs">
                          {idx + 1}
                        </td>
                      )}
                      {time && (
                        <td className="py-0.5 px-2 text-gray-500 select-none w-20 text-xs whitespace-nowrap">
                          {time}
                        </td>
                      )}
                      <td className={`py-0.5 px-3 ${styles.text} ${wrapLines ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'}`}>
                        <HighlightedText text={log.message} searchQuery={searchQuery} />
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
        <div className="flex items-center justify-between px-4 py-2 border-t border-gray-700 bg-gray-800/50 text-xs">
          <div className="flex items-center gap-4">
            <span className="text-gray-400">
              {filteredLogs.length} / {logs.length} lines
              {searchQuery && ` matching "${searchQuery}"`}
            </span>
            {isStreaming && (
              <span className="flex items-center gap-1.5 text-green-400">
                <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                Live
              </span>
            )}
          </div>

          <div className="flex items-center gap-4">
            {/* Options */}
            <label className="flex items-center gap-1.5 text-gray-400 cursor-pointer hover:text-white">
              <input
                type="checkbox"
                checked={showLineNumbers}
                onChange={(e) => setShowLineNumbers(e.target.checked)}
                className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
              />
              Line numbers
            </label>
            <label className="flex items-center gap-1.5 text-gray-400 cursor-pointer hover:text-white">
              <input
                type="checkbox"
                checked={wrapLines}
                onChange={(e) => setWrapLines(e.target.checked)}
                className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
              />
              Wrap lines
            </label>

            {/* Scroll to bottom */}
            {!autoScroll && (
              <button
                onClick={scrollToBottom}
                className="flex items-center gap-1 px-2 py-1 bg-primary-600 text-white rounded hover:bg-primary-500 transition-colors"
              >
                <ChevronDoubleDownIcon className="h-3 w-3" />
                Scroll to bottom
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
