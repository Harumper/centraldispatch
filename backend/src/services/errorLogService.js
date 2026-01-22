import prisma from '../config/database.js';

// In-memory buffer for recent errors (fast access)
const recentErrors = [];
const MAX_MEMORY_ERRORS = 100;

/**
 * Log a critical error
 * @param {Object} params
 * @param {string} params.service - Service name (e.g., "containerUpdate", "traefikService")
 * @param {string} params.operation - Operation name (e.g., "deployInstance", "autoApply")
 * @param {Error|string} params.error - Error object or message
 * @param {string} [params.severity] - "WARNING", "ERROR", or "CRITICAL"
 * @param {string} [params.instanceId] - Related instance ID
 * @param {string} [params.instanceName] - Related instance name
 * @param {Object} [params.metadata] - Additional context
 */
export async function logError({
  service,
  operation,
  error,
  severity = 'ERROR',
  instanceId = null,
  instanceName = null,
  metadata = null
}) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  const errorStack = error instanceof Error ? error.stack : null;

  const errorData = {
    service,
    operation,
    message: errorMessage,
    stack: errorStack,
    severity,
    instanceId,
    instanceName,
    metadata,
    occurredAt: new Date()
  };

  // Add to in-memory buffer
  recentErrors.unshift(errorData);
  if (recentErrors.length > MAX_MEMORY_ERRORS) {
    recentErrors.pop();
  }

  // Log to console with color coding
  const severityColors = {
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
        severity,
        instanceId,
        instanceName,
        metadata
      }
    });
  } catch (dbError) {
    // Don't throw if DB write fails - just log to console
    console.error('[ErrorLog] Failed to persist error to database:', dbError.message);
  }

  return errorData;
}

/**
 * Get recent errors from memory (fast)
 */
export function getRecentErrors(limit = 20) {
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
} = {}) {
  const where = {};
  if (service) where.service = service;
  if (severity) where.severity = severity;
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
export async function getErrorStats() {
  const now = new Date();
  const last24h = new Date(now - 24 * 60 * 60 * 1000);
  const last7d = new Date(now - 7 * 24 * 60 * 60 * 1000);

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
    byService: byService.reduce((acc, s) => ({ ...acc, [s.service]: s._count.id }), {}),
    bySeverity: bySeverity.reduce((acc, s) => ({ ...acc, [s.severity]: s._count.id }), {})
  };
}

/**
 * Mark error as resolved
 */
export async function resolveError(errorId, resolvedBy = null) {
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
export async function resolveErrors(errorIds, resolvedBy = null) {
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
export async function cleanupOldErrors(daysToKeep = 30) {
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
export function withErrorLogging(service, operation, asyncFn) {
  return async (...args) => {
    try {
      return await asyncFn(...args);
    } catch (error) {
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
