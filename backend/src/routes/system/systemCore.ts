// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { UpdatePreferencesSchema } from '../../schemas/settings.js';

const router = Router();

// Get system stats
router.get('/stats', async (req, res) => {
  try {
    const [
      traefikCount,
      domainCount,
      routeCount,
      recordCount
    ] = await Promise.all([
      prisma.traefikInstance.count(),
      prisma.domain.count(),
      prisma.route.count(),
      prisma.dnsRecord.count()
    ]);

    const runningInstances = await prisma.traefikInstance.count({
      where: { status: 'RUNNING' }
    });

    const syncFailedDomains = await prisma.domain.count({
      where: { syncStatus: 'SYNC_FAILED' }
    });

    res.json({
      traefik: {
        total: traefikCount,
        running: runningInstances
      },
      domains: {
        total: domainCount,
        syncFailed: syncFailedDomains
      },
      routes: routeCount,
      dnsRecords: recordCount
    });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// Get audit logs
router.get('/audit', async (req, res) => {
  try {
    const { category, action } = req.query;
    const limit = Math.min(Math.max(parseInt(String(req.query.limit)) || 50, 1), 1000);
    const offset = Math.max(parseInt(String(req.query.offset)) || 0, 0);

    const where: Prisma.AuditLogWhereInput = {};
    if (category) where.category = String(category) as Prisma.AuditLogWhereInput['category'];
    if (action) where.action = String(action) as Prisma.AuditLogWhereInput['action'];

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset
      }),
      prisma.auditLog.count({ where })
    ]);

    res.json({
      logs,
      total,
      limit,
      offset
    });
  } catch (error) {
    console.error('Error fetching audit logs:', error);
    res.status(500).json({ error: 'Failed to fetch audit logs' });
  }
});

// Get database info
router.get('/database', async (req, res) => {
  try {
    // Get table counts
    const counts = await Promise.all([
      prisma.traefikInstance.count(),
      prisma.traefikConfig.count(),
      prisma.domain.count(),
      prisma.dnsRecord.count(),
      prisma.route.count(),
      prisma.dnsCredential.count(),
      prisma.auditLog.count(),
      prisma.userPreference.count()
    ]);

    res.json({
      tables: {
        traefikInstance: counts[0],
        traefikConfig: counts[1],
        domain: counts[2],
        dnsRecord: counts[3],
        route: counts[4],
        ovhCredential: counts[5],
        auditLog: counts[6],
        userPreference: counts[7]
      },
      totalRecords: counts.reduce((a, b) => a + b, 0)
    });
  } catch (error) {
    console.error('Error fetching database info:', error);
    res.status(500).json({ error: 'Failed to fetch database info' });
  }
});

// User preferences
router.get('/preferences', async (req, res) => {
  try {
    const userId = req.session?.user?.id || 'anonymous';

    let preferences = await prisma.userPreference.findUnique({
      where: { userId }
    });

    if (!preferences) {
      preferences = await prisma.userPreference.create({
        data: { userId }
      });
    }

    res.json(preferences);
  } catch (error) {
    console.error('Error fetching preferences:', error);
    res.status(500).json({ error: 'Failed to fetch preferences' });
  }
});

router.put('/preferences', validateBody(UpdatePreferencesSchema), async (req, res) => {
  try {
    const userId = req.session?.user?.id || 'anonymous';
    const { canvasZoom, canvasPositionX, canvasPositionY, theme, sidebarCollapsed } = req.body;

    const preferences = await prisma.userPreference.upsert({
      where: { userId },
      update: {
        canvasZoom,
        canvasPositionX,
        canvasPositionY,
        theme,
        sidebarCollapsed
      },
      create: {
        userId,
        canvasZoom,
        canvasPositionX,
        canvasPositionY,
        theme,
        sidebarCollapsed
      }
    });

    res.json(preferences);
  } catch (error) {
    console.error('Error updating preferences:', error);
    res.status(500).json({ error: 'Failed to update preferences' });
  }
});

// Clear audit logs (admin only)
router.delete('/audit', requirePermission('settings:write'), async (req, res) => {
  try {
    const { olderThan } = req.query;

    const where: Prisma.AuditLogWhereInput = {};
    if (olderThan) {
      where.createdAt = { lt: new Date(String(olderThan)) };
    }

    const result = await prisma.auditLog.deleteMany({ where });

    res.json({ deleted: result.count });
  } catch (error) {
    console.error('Error clearing audit logs:', error);
    res.status(500).json({ error: 'Failed to clear audit logs' });
  }
});

export default router;
