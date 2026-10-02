// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import errorLogService from '../services/errorLogService.js';
import { requirePermission } from '../middleware/roleAuth.js';
import { validateBody } from '../middleware/validateBody.js';
import { ResolveManyErrorsSchema, CleanupErrorsSchema } from '../schemas/settings.js';

const router = Router();

// Get error statistics
router.get('/stats', async (req, res) => {
  try {
    const stats = await errorLogService.getErrorStats();
    res.json(stats);
  } catch (error) {
    console.error('Error getting error stats:', error);
    res.status(500).json({ error: 'Failed to get error stats' });
  }
});

// Get recent errors (from memory - fast)
router.get('/recent', async (req, res) => {
  try {
    const { limit = '20' } = req.query;
    const errors = errorLogService.getRecentErrors(parseInt(String(limit)));
    res.json(errors);
  } catch (error) {
    console.error('Error getting recent errors:', error);
    res.status(500).json({ error: 'Failed to get recent errors' });
  }
});

// Get errors with filters
router.get('/', async (req, res) => {
  try {
    const { service, severity, resolved } = req.query;
    const limit = Math.min(Math.max(parseInt(String(req.query.limit)) || 50, 1), 1000);
    const offset = Math.max(parseInt(String(req.query.offset)) || 0, 0);

    const result = await errorLogService.getErrors({
      service: service as string | undefined,
      severity: severity as string | undefined,
      resolved: resolved !== undefined ? resolved === 'true' : null,
      limit,
      offset
    });

    res.json(result);
  } catch (error) {
    console.error('Error getting errors:', error);
    res.status(500).json({ error: 'Failed to get errors' });
  }
});

// Resolve a single error
router.patch('/:id/resolve', requirePermission('settings:write'), async (req, res) => {
  try {
    const { id } = req.params;
    const resolvedBy = req.session?.user?.email || 'system';

    const error = await errorLogService.resolveError(id, resolvedBy);
    res.json(error);
  } catch (error) {
    console.error('Error resolving error:', error);
    res.status(500).json({ error: 'Failed to resolve error' });
  }
});

// Resolve multiple errors
router.post('/resolve-many', requirePermission('settings:write'), validateBody(ResolveManyErrorsSchema), async (req, res) => {
  try {
    const { ids } = req.body;
    const resolvedBy = req.session?.user?.email || 'system';

    if (!ids || !Array.isArray(ids)) {
      return res.status(400).json({ error: 'ids array is required' });
    }

    const result = await errorLogService.resolveErrors(ids, resolvedBy);
    res.json({ resolved: result.count });
  } catch (error) {
    console.error('Error resolving errors:', error);
    res.status(500).json({ error: 'Failed to resolve errors' });
  }
});

// Cleanup old errors
router.post('/cleanup', requirePermission('settings:write'), validateBody(CleanupErrorsSchema), async (req, res) => {
  try {
    const { daysToKeep = 30 } = req.body;
    const count = await errorLogService.cleanupOldErrors(parseInt(daysToKeep));
    res.json({ deleted: count });
  } catch (error) {
    console.error('Error cleaning up errors:', error);
    res.status(500).json({ error: 'Failed to cleanup errors' });
  }
});

export default router;
