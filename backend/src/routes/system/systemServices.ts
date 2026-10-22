// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import validationService from '../../services/validationService.js';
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

// Backup endpoints moved to /api/snapshots (see routes/snapshots.ts).

// =============================================
// Scheduler Endpoints
// =============================================

// Get scheduler status
router.get('/scheduler/status', async (req, res) => {
  try {
    const status = await schedulerService.getSchedulerStatus(); // async: without await the client got « {} » and a rejection escaped the catch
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

export default router;
