// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * POST /api/auth/keycloak/diagnose — admin-only (settings:write), on demand (never on page
 * load): runs the server-side Keycloak diagnostic and returns one { status, detail } per
 * point. GET /api/auth/keycloak/config returns the known values for the prefilled guide
 * (no network call). The client secret never appears in any response or log.
 */
import { Router } from 'express';
import { requirePermission } from '../../middleware/roleAuth.js';
import { diagnoseKeycloak, keycloakGuideValues } from '../../services/keycloakDiagnostic.js';

const router = Router();

router.post('/keycloak/diagnose', requirePermission('settings:write'), async (_req, res) => {
  try {
    res.json(await diagnoseKeycloak());
  } catch (error) {
    console.error('[KeycloakDiagnose] failed:', (error as Error).message);
    res.status(500).json({ error: 'Keycloak diagnostic failed' });
  }
});

/** The known config values for the prefilled guide — local read, no Keycloak call, no secret. */
router.get('/keycloak/config', requirePermission('settings:write'), (_req, res) => {
  res.json(keycloakGuideValues());
});

export default router;
