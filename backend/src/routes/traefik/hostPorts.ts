// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * GET /host-ports — ports already published on the Docker host (every running container),
 * so the wizard and the instance form warn before a deploy is even tried. Only port,
 * protocol, container name and owning instance are returned.
 * `?excludeInstanceId=` leaves out that instance's own container (editing its ports).
 */
import { Router } from 'express';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { listHostPorts } from '../../services/traefik/hostPorts.js';

const router = Router();

router.get('/host-ports', requirePermission('traefik:read'), async (req, res) => {
  try {
    const excludeId = typeof req.query.excludeInstanceId === 'string' ? req.query.excludeInstanceId : '';
    const excluded = excludeId ? await prisma.traefikInstance.findUnique({ where: { id: excludeId }, select: { containerName: true } }) : null;
    res.json({ ports: await listHostPorts({ excludeContainer: excluded?.containerName }) });
  } catch (error) {
    console.error('[HostPorts] Failed to list host ports:', (error as Error).message);
    res.status(503).json({ error: 'Could not read the ports in use on the Docker host' });
  }
});

export default router;
