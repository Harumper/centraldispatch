// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4c — /api/master-ha (mounted whenever this edition carries the module; it reads the state
 * whether HA is on or not):
 *   GET  /status          the HA state, read only (haStatus.ts)
 *   POST /edge-recreate   { masterId } — the explicit gesture of lot C4 (a drifted edge is never replaced
 *                         automatically): image pulled first, the new edge started before the old goes.
 *                         ADMIN only (403 ADMIN_ONLY), refused (409) while HA is off.
 * Retrait de l'agent (lot 4): the standby hosts' revocation (lot R2) is gone with multi-host HA.
 */
import { Router } from 'express';
import { z } from 'zod';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { adminOnly } from '../../middleware/adminOnly.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { haActive, publicEntryPoints, replicaNames } from './haTopology.js';
import { haStatus } from './haStatus.js';

export const haRouter = Router();
const Recreate = z.object({ masterId: z.guid() }).strict();

haRouter.get('/status', requirePermission('settings:read'), async (_req, res) => {
  try { res.json(await haStatus()); } catch (e) {
    console.error('[MasterHa] status failed:', (e as Error).message);
    res.status(500).json({ error: 'Failed to read the HA state' });
  }
});

haRouter.post('/edge-recreate', requirePermission('settings:write'), adminOnly('recreate the HA edge'), validateBody(Recreate), async (req, res) => {
  try {
    const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true, masterReplicas: true, masterEdgeSubnet: true } });
    if (!haActive(s)) return res.status(409).json({ error: 'Master HA is off: there is no edge to recreate', code: 'HA_OFF' });
    const m = await prisma.traefikInstance.findFirst({ where: { id: (req.body as z.infer<typeof Recreate>).masterId, role: 'MASTER' }, include: { entryPoints: true } });
    if (!m) return res.status(404).json({ error: 'Master not found' });
    const { recreateEdge } = await import('./edge.js');
    await recreateEdge(m.containerName, publicEntryPoints(m), replicaNames(m.containerName, s!.masterReplicas));
    await logAudit({ action: AuditAction.UPDATE, category: AuditCategory.SYSTEM, resourceType: 'MasterHaEdge', resourceId: m.id, resourceName: m.name, userId: req.session?.user?.id }).catch(() => {});
    res.json(await haStatus());
  } catch (e) {
    console.error('[MasterHa] edge recreate failed:', (e as Error).message);
    res.status(500).json({ error: `Edge recreate failed: ${(e as Error).message}` });
  }
});
