// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Traefik image versions — lists stable tags from Docker Hub for the
 * settings version picker.
 */
import { Router } from 'express';
import { getTraefikVersions } from '../../services/traefikVersionsService.js';

const router = Router();

router.get('/traefik-versions', async (_req, res) => {
  try {
    const versions = await getTraefikVersions();
    res.json(versions);
  } catch (error) {
    console.error('[TraefikVersions] Failed to fetch versions:', error);
    res.status(502).json({ error: 'Failed to fetch Traefik versions from Docker Hub' });
  }
});

export default router;
