// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { operableInstance } from '../../middleware/scopeGuards.js';
import { restartInstance } from '../../services/traefik/containerRestart.js';

const router = Router();

// Restart the instance's container (same container, same config). operableInstance runs first:
// a client's out-of-scope or Master target is a 404 before any Docker call.
router.post('/instances/:id/restart', operableInstance, requirePermission('traefik:deploy'), async (req, res) => {
  try {
    const { id } = req.params;
    await restartInstance(id);
    await prisma.traefikInstance.update({ where: { id }, data: { status: 'RUNNING' } });
    await logAudit({ action: AuditAction.START, category: AuditCategory.TRAEFIK, resourceType: 'TraefikInstance', resourceId: id, message: 'Instance restarted', userId: req.session?.user?.id });
    res.json({ success: true });
  } catch (error) {
    console.error('[Traefik] Error restarting instance:', (error as Error).message);
    res.status(500).json({ error: 'Failed to restart instance' });
  }
});

export default router;
