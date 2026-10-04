// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Traefik image versions — the supported stable tags from Docker Hub for the settings version
 * picker, and the version rule itself (range + default).
 */
import { Router } from 'express';
import { getTraefikVersions } from '../../services/traefikVersionsService.js';
import { TRAEFIK_IMAGE } from '../../services/traefik/dockerClient.js';
import { DEFAULT_TRAEFIK_IMAGE, MIN_TRAEFIK_VERSION, BELOW_TRAEFIK_MAJOR } from '../../services/traefik/traefikVersionPolicy.js';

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

/** The version rule, without any network call: the picker shows the range and the default. */
router.get('/traefik-image-policy', (_req, res) => {
  res.json({
    defaultImage: TRAEFIK_IMAGE, // TRAEFIK_IMAGE env, else the built-in default
    builtInDefault: DEFAULT_TRAEFIK_IMAGE,
    minVersion: `v${MIN_TRAEFIK_VERSION.join('.')}`,
    belowMajor: BELOW_TRAEFIK_MAJOR,
  });
});

export default router;
