// SPDX-License-Identifier: AGPL-3.0-or-later
import prisma from '../config/database.js';
import type { AuditAction as PrismaAuditAction, AuditCategory as PrismaAuditCategory } from '@prisma/client';
import type { Prisma } from '@prisma/client';

const SENSITIVE_FIELDS = ['password', 'secret', 'token', 'apiKey', 'appKey', 'appSecret', 'consumerKey', 'smtpPass', 'discordWebhookUrl', 'webhookUrl'];

function sanitizeForAudit(state: unknown): unknown {
  if (!state || typeof state !== 'object') return state;
  const sanitized = JSON.parse(JSON.stringify(state));
  for (const key of Object.keys(sanitized)) {
    if (SENSITIVE_FIELDS.some(f => key.toLowerCase().includes(f.toLowerCase()))) {
      sanitized[key] = '[REDACTED]';
    }
  }
  return sanitized;
}

interface LogAuditParams {
  action: PrismaAuditAction;
  category: PrismaAuditCategory;
  resourceType: string;
  resourceId: string;
  resourceName?: string | null;
  previousState?: Prisma.InputJsonValue | null;
  newState?: Prisma.InputJsonValue | null;
  userId?: string | null;
  userEmail?: string | null;
  userIp?: string | null;
  ipAddress?: string | null;
  message?: string | null;
  error?: string | null;
}

export async function logAudit({
  action,
  category,
  resourceType,
  resourceId,
  resourceName = null,
  previousState = null,
  newState = null,
  userId = null,
  userEmail = null,
  userIp = null,
  message = null,
  error = null
}: LogAuditParams): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        action,
        category,
        resourceType,
        resourceId,
        resourceName,
        previousState: (sanitizeForAudit(previousState) as Prisma.InputJsonValue) ?? undefined,
        newState: (sanitizeForAudit(newState) as Prisma.InputJsonValue) ?? undefined,
        userId,
        userEmail,
        userIp,
        message,
        error
      }
    });
  } catch (err: unknown) {
    console.error('Failed to log audit:', err);
  }
}

export const AuditAction = {
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
  SYNC: 'SYNC',
  DEPLOY: 'DEPLOY',
  START: 'START',
  STOP: 'STOP',
  ERROR: 'ERROR',
  LOGIN_FAILED: 'LOGIN_FAILED',
  PASSWORD_CHANGE: 'PASSWORD_CHANGE',
  PASSWORD_RESET: 'PASSWORD_RESET',
  ACCOUNT_UNLOCK: 'ACCOUNT_UNLOCK'
} as const;

export const AuditCategory = {
  TRAEFIK: 'TRAEFIK',
  DOMAIN: 'DOMAIN',
  ROUTE: 'ROUTE',
  DNS: 'DNS',
  OVH: 'OVH',
  SYSTEM: 'SYSTEM',
  AUTH: 'AUTH'
} as const;
