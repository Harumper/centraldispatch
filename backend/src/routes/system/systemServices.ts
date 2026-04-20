import { Router } from 'express';
import validationService from '../../services/validationService.js';
import backupService from '../../services/backupService.js';
import schedulerService from '../../services/schedulerService.js';
import { requirePermission } from '../../middleware/roleAuth.js';

const router = Router();

// =============================================
// Validation Endpoints
// =============================================

// Detect route conflicts
router.get('/validation/conflicts', async (req, res) => {
  try {
    const { instanceId } = req.query;
    const result = await validationService.detectRouteConflicts((instanceId as string | undefined) || null);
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
    const result = await validationService.detectRouteIssues((instanceId as string | undefined) || null);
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
router.post('/backups', requirePermission('backup:write'), async (req, res) => {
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
    res.status(404).json({ error: (error as Error).message });
  }
});

// Download a backup archive (v3 tar.gz only; legacy v1 dirs cannot be streamed)
router.get('/backups/:name/download', async (req, res) => {
  try {
    const { name } = req.params;
    if (!/^snapshot-[\w\-.]+\.tar\.gz$/.test(name)) {
      return res.status(400).json({ error: 'Invalid snapshot name' });
    }
    const archivePath = await backupService.getBackupArchivePath(name);
    if (!archivePath) {
      return res.status(404).json({ error: 'Archive not found (legacy backups have no download)' });
    }
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.sendFile(archivePath);
  } catch (error) {
    console.error('Error downloading backup:', error);
    res.status(500).json({ error: 'Failed to download backup' });
  }
});

// Restore a backup (merge mode: add missing records, keep existing ones)
router.post('/backups/:name/restore', requirePermission('backup:write'), async (req, res) => {
  try {
    const { name } = req.params;
    const userId = req.session?.user?.id || null;
    const result = await backupService.restoreBackup(name, userId);
    res.json(result);
  } catch (error) {
    console.error('Error restoring backup:', error);
    res.status(500).json({ error: 'Failed to restore backup: ' + (error as Error).message });
  }
});

// Delete backup
router.delete('/backups/:name', requirePermission('backup:write'), async (req, res) => {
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
router.post('/scheduler/backup', requirePermission('settings:write'), async (req, res) => {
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
router.post('/scheduler/cert-renewal', requirePermission('settings:write'), async (req, res) => {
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
    const { days = '30' } = req.query;
    const certs = await schedulerService.getCertificatesExpiringSoon(parseInt(String(days)));
    res.json(certs);
  } catch (error) {
    console.error('Error getting expiring certs:', error);
    res.status(500).json({ error: 'Failed to get expiring certificates' });
  }
});

export default router;
