import { useState, useEffect, useRef } from 'react';
import { XMarkIcon, ArrowPathIcon, PauseIcon, PlayIcon, TrashIcon } from '@heroicons/react/24/outline';

const API_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:23000`;

export default function LogsModal({ instance, onClose }) {
  const [logs, setLogs] = useState([]);
  const [isStreaming, setIsStreaming] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [filter, setFilter] = useState('all'); // all, stdout, stderr
  const logsEndRef = useRef(null);
  const logsContainerRef = useRef(null);
  const eventSourceRef = useRef(null);

  // Load initial logs
  useEffect(() => {
    loadInitialLogs();
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, [instance.id]);

  // Start streaming when component mounts or streaming is enabled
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

  // Auto-scroll to bottom
  useEffect(() => {
    if (autoScroll && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, autoScroll]);

  const loadInitialLogs = async () => {
    try {
      const response = await fetch(`${API_URL}/api/traefik/instances/${instance.id}/logs?tail=200`, {
        credentials: 'include'
      });
      if (response.ok) {
        const data = await response.json();
        setLogs(data.map((log, idx) => ({ ...log, id: `initial-${idx}` })));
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
          setLogs(prev => [...prev.slice(-500), { ...data, id: `stream-${Date.now()}-${Math.random()}` }]);
        } else if (data.type === 'error') {
          setLogs(prev => [...prev, {
            type: 'error',
            message: `Error: ${data.message}`,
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
      // If user scrolls up, disable auto-scroll
      const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
      setAutoScroll(isAtBottom);
    }
  };

  const clearLogs = () => {
    setLogs([]);
  };

  const filteredLogs = logs.filter(log => {
    if (filter === 'all') return true;
    return log.type === filter;
  });

  const getLogColor = (type) => {
    switch (type) {
      case 'stderr':
        return 'text-red-400';
      case 'error':
        return 'text-red-500 font-bold';
      default:
        return 'text-gray-300';
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
      <div className="bg-gray-900 rounded-xl w-full max-w-6xl h-[85vh] border border-gray-700 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <div className="flex items-center gap-4">
            <h2 className="text-xl font-semibold text-white">
              Logs - {instance.name}
            </h2>
            <span className={`text-xs px-2 py-1 rounded ${
              instance.status === 'RUNNING' ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'
            }`}>
              {instance.status}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Filter */}
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="px-3 py-1.5 bg-gray-800 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-primary-500"
            >
              <option value="all">All Logs</option>
              <option value="stdout">Stdout</option>
              <option value="stderr">Stderr</option>
            </select>

            {/* Stream toggle */}
            <button
              onClick={() => setIsStreaming(!isStreaming)}
              className={`p-2 rounded transition-colors ${
                isStreaming
                  ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                  : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
              }`}
              title={isStreaming ? 'Pause stream' : 'Resume stream'}
            >
              {isStreaming ? <PauseIcon className="h-5 w-5" /> : <PlayIcon className="h-5 w-5" />}
            </button>

            {/* Refresh */}
            <button
              onClick={loadInitialLogs}
              className="p-2 bg-gray-700 text-gray-400 rounded hover:bg-gray-600 transition-colors"
              title="Reload logs"
            >
              <ArrowPathIcon className="h-5 w-5" />
            </button>

            {/* Clear */}
            <button
              onClick={clearLogs}
              className="p-2 bg-gray-700 text-gray-400 rounded hover:bg-gray-600 transition-colors"
              title="Clear logs"
            >
              <TrashIcon className="h-5 w-5" />
            </button>

            {/* Close */}
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-white transition-colors"
            >
              <XMarkIcon className="h-6 w-6" />
            </button>
          </div>
        </div>

        {/* Logs container */}
        <div
          ref={logsContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto p-4 font-mono text-sm bg-gray-950"
        >
          {filteredLogs.length === 0 ? (
            <div className="text-center text-gray-500 py-12">
              {instance.status !== 'RUNNING' ? (
                <p>Container is not running. Start the instance to see logs.</p>
              ) : (
                <p>No logs available. Waiting for output...</p>
              )}
            </div>
          ) : (
            <div className="space-y-0.5">
              {filteredLogs.map((log) => (
                <div key={log.id} className={`${getLogColor(log.type)} whitespace-pre-wrap break-all`}>
                  {log.type === 'stderr' && <span className="text-red-500 mr-2">[ERR]</span>}
                  {log.message}
                </div>
              ))}
            </div>
          )}
          <div ref={logsEndRef} />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-2 border-t border-gray-700 text-xs text-gray-500">
          <div className="flex items-center gap-4">
            <span>{filteredLogs.length} lines</span>
            {isStreaming && (
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                Live
              </span>
            )}
          </div>
          <div>
            {autoScroll ? 'Auto-scroll enabled' : 'Auto-scroll disabled (scroll to bottom to re-enable)'}
          </div>
        </div>
      </div>
    </div>
  );
}
