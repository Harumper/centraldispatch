// SPDX-License-Identifier: AGPL-3.0-or-later
import { formatTime as formatLocalTime } from '../../utils/formatDate';
// Log-related types, parsing utilities, and style helpers

export type LogLevel = 'error' | 'warn' | 'debug' | 'info' | 'default';

export type LogFilter = 'all' | 'stdout' | 'stderr' | 'error' | 'warn';

export interface LogEntry {
  id: string;
  type: 'stdout' | 'stderr' | 'error';
  message: string;
  level: LogLevel;
  timestamp: string | null;
}

export interface LogLevelStyles {
  bg: string;
  border: string;
  text: string;
}

export interface LogStats {
  total: number;
  errors: number;
  warnings: number;
}

/** Parse log level from a raw log message by keyword matching. */
export function parseLogLevel(message: string): LogLevel {
  const lowerMsg = message.toLowerCase();
  if (lowerMsg.includes('error') || lowerMsg.includes('fatal') || lowerMsg.includes('panic')) return 'error';
  if (lowerMsg.includes('warn') || lowerMsg.includes('warning')) return 'warn';
  if (lowerMsg.includes('debug') || lowerMsg.includes('trace')) return 'debug';
  if (lowerMsg.includes('info')) return 'info';
  return 'default';
}

/** Extract a timestamp string from common log formats. */
export function parseTimestamp(message: string): string | null {
  // ISO format: 2024-01-15T10:30:45Z or 2024-01-15T10:30:45.123Z
  const isoMatch = message.match(/(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)/);
  if (isoMatch) return isoMatch[1];

  // Slash-separated: 2024/01/15 10:30:45
  const slashMatch = message.match(/(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2})/);
  if (slashMatch) return slashMatch[1];

  // Traefik format: time="2024-01-15T10:30:45Z"
  const traefikMatch = message.match(/time="([^"]+)"/);
  if (traefikMatch) return traefikMatch[1];

  return null;
}

/** Format a raw timestamp string into HH:MM:SS for display. */
export function formatTime(timestamp: string | null): string {
  if (!timestamp) return '';
  try {
    const date = new Date(timestamp);
    if (isNaN(date.getTime())) return timestamp.substring(11, 19);
    return formatLocalTime(date);
  } catch {
    return '';
  }
}

/** Return Tailwind class sets based on log level and stream type. */
export function getLevelStyles(level: LogLevel, type: string): LogLevelStyles {
  if (type === 'stderr' || level === 'error') {
    return { bg: 'bg-danger-bg', border: 'border-l-danger', text: 'text-danger' };
  }
  if (level === 'warn') {
    return { bg: 'bg-warning-bg', border: 'border-l-warning', text: 'text-warning' };
  }
  if (level === 'debug') {
    return { bg: '', border: 'border-l-border-secondary', text: 'text-content-muted' };
  }
  return { bg: '', border: 'border-l-transparent', text: 'text-neutral' };
}

/** Compute aggregate stats from a log array. */
export function computeStats(logs: LogEntry[]): LogStats {
  return {
    total: logs.length,
    errors: logs.filter(l => l.level === 'error' || l.type === 'stderr').length,
    warnings: logs.filter(l => l.level === 'warn').length,
  };
}

/** Filter logs by type/level and search query. */
export function filterLogs(logs: LogEntry[], filter: LogFilter, searchQuery: string): LogEntry[] {
  return logs.filter(log => {
    if (filter === 'stdout' && log.type !== 'stdout') return false;
    if (filter === 'stderr' && log.type !== 'stderr') return false;
    if (filter === 'error' && log.level !== 'error') return false;
    if (filter === 'warn' && log.level !== 'warn') return false;

    if (searchQuery) {
      return log.message.toLowerCase().includes(searchQuery.toLowerCase());
    }

    return true;
  });
}
