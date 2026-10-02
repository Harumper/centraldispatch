// SPDX-License-Identifier: AGPL-3.0-or-later
import { ErrorSeverity, Prisma } from '@prisma/client';
import prisma from '../config/database.js';

import type { CriticalErrorLog } from '@prisma/client';

type JsonRecord = Record<string, Prisma.InputJsonValue | null>;

interface ErrorData {
  service: string;
  operation: string;
  message: string;
  stack: string | null;
  severity: string;
  instanceId: string | null;
  instanceName: string | null;
  metadata: JsonRecord | null;
  occurredAt: Date;
}

interface LogErrorParams {
  service: string;
  operation: string;
  error: Error | string | unknown;
  severity?: string;
  instanceId?: string | null;
  instanceName?: string | null;
  metadata?: JsonRecord | null;
}

interface GetErrorsParams {
  service?: string | null;
  severity?: string | null;
  resolved?: boolean | null;
  limit?: number;
  offset?: number;
}

interface GetErrorsResult {
  errors: CriticalErrorLog[];
  total: number;
  limit: number;
  offset: number;
}

interface ErrorStats {
  totalUnresolved: number;
  criticalUnresolved: number;
  last24h: number;
  last7d: number;
  byService: Record<string, number>;
  bySeverity: Record<string, number>;
}

// In-memory buffer for recent errors (fast access)
const recentErrors: ErrorData[] = [];
const MAX_MEMORY_ERRORS: number = 100;

/**
 * Log a critical error
 */
export async function logError({
  service,
  operation,
  error,
  severity = 'ERROR',
  instanceId = null,
  instanceName = null,
  metadata = null
}: LogErrorParams): Promise<ErrorData> {
  const errorMessage = error instanceof Error ? error.message : String(error);
  const errorStack = error instanceof Error ? error.stack || null : null;

  const errorData: ErrorData = {
    service,
    operation,
    message: errorMessage,
    stack: errorStack,
    severity,
    instanceId: instanceId ?? null,
    instanceName: instanceName ?? null,
    metadata,
    occurredAt: new Date()
  };

  // Add to in-memory buffer
  recentErrors.unshift(errorData);
  if (recentErrors.length > MAX_MEMORY_ERRORS) {
    recentErrors.pop();
  }

  // Log to console with color coding
  const severityColors: Record<string, string> = {
    WARNING: '\x1b[33m',  // Yellow
    ERROR: '\x1b[31m',    // Red
    CRITICAL: '\x1b[35m'  // Magenta
  };
  const reset = '\x1b[0m';
  const color = severityColors[severity] || '\x1b[31m';

  console.error(`${color}[${severity}]${reset} [${service}:${operation}] ${errorMessage}`);
  if (severity === 'CRITICAL' && errorStack) {
    console.error(errorStack);
  }

  // Persist to database
  try {
    await prisma.criticalErrorLog.create({
      data: {
        service,
        operation,
        message: errorMessage,
        stack: errorStack,
        severity: severity as ErrorSeverity,
        instanceId: instanceId ?? undefined,
        instanceName: instanceName ?? undefined,
        metadata: metadata ?? Prisma.JsonNull
      }
    });
  } catch (dbError: unknown) {
    // Don't throw if DB write fails - just log to console
    console.error('[ErrorLog] Failed to persist error to database:', dbError instanceof Error ? dbError.message : String(dbError));
  }

  return errorData;
}

/**
 * Get recent errors from memory (fast)
 */
export function getRecentErrors(limit: number = 20): ErrorData[] {
  return recentErrors.slice(0, limit);
}

/**
 * Get errors from database with filters
 */
export async function getErrors({
  service = null,
  severity = null,
  resolved = null,
  limit = 50,
  offset = 0
}: GetErrorsParams = {}): Promise<GetErrorsResult> {
  const where: Prisma.CriticalErrorLogWhereInput = {};
  if (service) where.service = service;
  if (severity) where.severity = severity as ErrorSeverity;
  if (resolved !== null) where.resolved = resolved;

  const [errors, total] = await Promise.all([
    prisma.criticalErrorLog.findMany({
      where,
      orderBy: { occurredAt: 'desc' },
      take: limit,
      skip: offset
    }),
    prisma.criticalErrorLog.count({ where })
  ]);

  return { errors, total, limit, offset };
}

/**
 * Get error statistics
 */
export async function getErrorStats(): Promise<ErrorStats> {
  const now = new Date();
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [
    totalUnresolved,
    criticalUnresolved,
    last24hCount,
    last7dCount,
    byService,
    bySeverity
  ] = await Promise.all([
    prisma.criticalErrorLog.count({ where: { resolved: false } }),
    prisma.criticalErrorLog.count({ where: { resolved: false, severity: 'CRITICAL' } }),
    prisma.criticalErrorLog.count({ where: { occurredAt: { gte: last24h } } }),
    prisma.criticalErrorLog.count({ where: { occurredAt: { gte: last7d } } }),
    prisma.criticalErrorLog.groupBy({
      by: ['service'],
      _count: { id: true },
      where: { resolved: false }
    }),
    prisma.criticalErrorLog.groupBy({
      by: ['severity'],
      _count: { id: true },
      where: { resolved: false }
    })
  ]);

  return {
    totalUnresolved,
    criticalUnresolved,
    last24h: last24hCount,
    last7d: last7dCount,
    byService: byService.reduce((acc: Record<string, number>, s) => ({ ...acc, [s.service]: s._count.id }), {}),
    bySeverity: bySeverity.reduce((acc: Record<string, number>, s) => ({ ...acc, [s.severity]: s._count.id }), {})
  };
}

/**
 * Mark error as resolved
 */
export async function resolveError(errorId: string, resolvedBy: string | null = null): Promise<CriticalErrorLog> {
  return prisma.criticalErrorLog.update({
    where: { id: errorId },
    data: {
      resolved: true,
      resolvedAt: new Date(),
      resolvedBy
    }
  });
}

/**
 * Mark multiple errors as resolved
 */
export async function resolveErrors(errorIds: string[], resolvedBy: string | null = null): Promise<Prisma.BatchPayload> {
  return prisma.criticalErrorLog.updateMany({
    where: { id: { in: errorIds } },
    data: {
      resolved: true,
      resolvedAt: new Date(),
      resolvedBy
    }
  });
}

/**
 * Cleanup old resolved errors (keep last 30 days)
 */
export async function cleanupOldErrors(daysToKeep: number = 30): Promise<number> {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

  const result = await prisma.criticalErrorLog.deleteMany({
    where: {
      resolved: true,
      occurredAt: { lt: cutoffDate }
    }
  });

  if (result.count > 0) {
    console.log(`[ErrorLog] Cleaned up ${result.count} old resolved errors`);
  }

  return result.count;
}

/**
 * Helper to wrap async operations with error logging
 */
export function withErrorLogging<A extends unknown[], R>(
  service: string,
  operation: string,
  asyncFn: (...args: A) => Promise<R>
): (...args: A) => Promise<R> {
  return async (...args: A): Promise<R> => {
    try {
      return await asyncFn(...args);
    } catch (error: unknown) {
      await logError({
        service,
        operation,
        error,
        severity: 'ERROR'
      });
      throw error;
    }
  };
}

export default {
  logError,
  getRecentErrors,
  getErrors,
  getErrorStats,
  resolveError,
  resolveErrors,
  cleanupOldErrors,
  withErrorLogging
};
