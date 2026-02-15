import prisma from '../config/database.js';
import type { AuditAction as PrismaAuditAction, AuditCategory as PrismaAuditCategory } from '@prisma/client';
import type { Prisma } from '@prisma/client';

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
        previousState: previousState ?? undefined,
        newState: newState ?? undefined,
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
  ERROR: 'ERROR'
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
