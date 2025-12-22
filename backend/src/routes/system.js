import { Router } from 'express';
import prisma from '../config/database.js';
import validationService from '../services/validationService.js';
import backupService from '../services/backupService.js';
import schedulerService from '../services/schedulerService.js';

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

    const activeDomains = await prisma.domain.count({
      where: { status: 'ACTIVE' }
    });

    res.json({
      traefik: {
        total: traefikCount,
        running: runningInstances
      },
      domains: {
        total: domainCount,
        active: activeDomains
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
    const { category, action, limit = 50, offset = 0 } = req.query;

    const where = {};
    if (category) where.category = category;
    if (action) where.action = action;

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: parseInt(limit),
        skip: parseInt(offset)
      }),
      prisma.auditLog.count({ where })
    ]);

    res.json({
      logs,
      total,
      limit: parseInt(limit),
      offset: parseInt(offset)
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
      prisma.ovhCredential.count(),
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

router.put('/preferences', async (req, res) => {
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
router.delete('/audit', async (req, res) => {
  try {
    const { olderThan } = req.query;

    const where = {};
    if (olderThan) {
      where.createdAt = { lt: new Date(olderThan) };
    }

    const result = await prisma.auditLog.deleteMany({ where });

    res.json({ deleted: result.count });
  } catch (error) {
    console.error('Error clearing audit logs:', error);
    res.status(500).json({ error: 'Failed to clear audit logs' });
  }
});

// =============================================
// Validation Endpoints
// =============================================

// Detect route conflicts
router.get('/validation/conflicts', async (req, res) => {
  try {
    const { instanceId } = req.query;
    const result = await validationService.detectRouteConflicts(instanceId || null);
    res.json(result);
  } catch (error) {
    console.error('Error detecting conflicts:', error);
    res.status(500).json({ error: 'Failed to detect conflicts' });
  }
});

// Detect route issues
router.get('/validation/issues', async (req, res) => {
  try {
    const { instanceId } = req.query;
    const result = await validationService.detectRouteIssues(instanceId || null);
    res.json(result);
  } catch (error) {
    console.error('Error detecting issues:', error);
    res.status(500).json({ error: 'Failed to detect issues' });
  }
});

// Full pre-deployment validation
router.get('/validation/pre-deploy/:instanceId', async (req, res) => {
  try {
    const { instanceId } = req.params;
    const result = await validationService.validateBeforeDeployment(instanceId);
    res.json(result);
  } catch (error) {
    console.error('Error validating deployment:', error);
    res.status(500).json({ error: 'Failed to validate deployment' });
  }
});

// =============================================
// Backup Endpoints
// =============================================

// List backups
router.get('/backups', async (req, res) => {
  try {
    const backups = await backupService.listBackups();
    res.json(backups);
  } catch (error) {
    console.error('Error listing backups:', error);
    res.status(500).json({ error: 'Failed to list backups' });
  }
});

// Create backup
router.post('/backups', async (req, res) => {
  try {
    const userId = req.session?.user?.id || null;
    const result = await backupService.createBackup(userId);
    res.json(result);
  } catch (error) {
    console.error('Error creating backup:', error);
    res.status(500).json({ error: 'Failed to create backup' });
  }
});

// Get backup details
router.get('/backups/:name', async (req, res) => {
  try {
    const { name } = req.params;
    const backup = await backupService.getBackup(name);
    res.json(backup);
  } catch (error) {
    console.error('Error getting backup:', error);
    res.status(404).json({ error: error.message });
  }
});

// Delete backup
router.delete('/backups/:name', async (req, res) => {
  try {
    const { name } = req.params;
    const userId = req.session?.user?.id || null;
    const result = await backupService.deleteBackup(name, userId);
    res.json(result);
  } catch (error) {
    console.error('Error deleting backup:', error);
    res.status(500).json({ error: 'Failed to delete backup' });
  }
});

// =============================================
// Scheduler Endpoints
// =============================================

// Get scheduler status
router.get('/scheduler/status', (req, res) => {
  try {
    const status = schedulerService.getSchedulerStatus();
    res.json(status);
  } catch (error) {
    console.error('Error getting scheduler status:', error);
    res.status(500).json({ error: 'Failed to get scheduler status' });
  }
});

// Trigger manual backup
router.post('/scheduler/backup', async (req, res) => {
  try {
    const userId = req.session?.user?.id || null;
    const result = await schedulerService.triggerBackup(userId);
    res.json(result);
  } catch (error) {
    console.error('Error triggering backup:', error);
    res.status(500).json({ error: 'Failed to trigger backup' });
  }
});

// Trigger certificate renewal check
router.post('/scheduler/cert-renewal', async (req, res) => {
  try {
    const result = await schedulerService.triggerCertRenewalCheck();
    res.json(result);
  } catch (error) {
    console.error('Error triggering cert renewal:', error);
    res.status(500).json({ error: 'Failed to trigger certificate renewal' });
  }
});

// Get expiring certificates
router.get('/certificates/expiring', async (req, res) => {
  try {
    const { days = 30 } = req.query;
    const certs = await schedulerService.getCertificatesExpiringSoon(parseInt(days));
    res.json(certs);
  } catch (error) {
    console.error('Error getting expiring certs:', error);
    res.status(500).json({ error: 'Failed to get expiring certificates' });
  }
});

export default router;
