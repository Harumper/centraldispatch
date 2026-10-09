// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Backends Actions — manual host reachability check (the same probe runs
 * periodically, see services/backendReachability.ts).
 */
import { Router } from 'express';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { checkHost } from '../../services/backendReachability.js';
import { scopedBackend } from '../../middleware/scopeGuards.js';

const router = Router();

// ===========================================
// POST /api/backends/:id/check
// ===========================================
router.post('/:id/check', scopedBackend, requirePermission('backends:read'), async (req, res) => {
  try {
    const backend = await prisma.backend.findUnique({ where: { id: req.params.id } });
    if (!backend) return res.status(404).json({ error: 'Backend not found' });
    // checkHost is blind to a VPN address (an IP always "resolves"): the VPN module checks remote backends.
    if (backend.meshNodeId) {
      return res.status(409).json({ error: 'A remote backend is checked through the VPN module', code: 'REMOTE_BACKEND', route: `/api/vpn/backends/${backend.id}/check` });
    }

    const result = await checkHost(backend.host);

    const updated = await prisma.backend.update({
      where: { id: backend.id },
      data: {
        reachable: result.reachable,
        lastCheckedAt: new Date(),
        lastError: result.error || null
      }
    });

    res.json(updated);
  } catch (error) {
    console.error('[Backends] Check error:', error);
    res.status(500).json({ error: 'Failed to check backend' });
  }
});

export default router;
