import prisma from '../config/database.js';

export async function logAudit({
  action,
  category,
  resourceType,
  resourceId,
  resourceName,
  previousState = null,
  newState = null,
  userId = null,
  userEmail = null,
  userIp = null,
  message = null,
  error = null
}) {
  try {
    await prisma.auditLog.create({
      data: {
        action,
        category,
        resourceType,
        resourceId,
        resourceName,
        previousState,
        newState,
        userId,
        userEmail,
        userIp,
        message,
        error
      }
    });
  } catch (err) {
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
};

export const AuditCategory = {
  TRAEFIK: 'TRAEFIK',
  DOMAIN: 'DOMAIN',
  ROUTE: 'ROUTE',
  DNS: 'DNS',
  OVH: 'OVH',
  SYSTEM: 'SYSTEM',
  AUTH: 'AUTH'
};
