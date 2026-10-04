// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * POST /api/auth/keycloak/diagnose — admin-only (settings:write), on demand (never on page
 * load): runs the server-side Keycloak diagnostic and returns one { status, detail } per
 * point. The client secret never appears in the response or the logs.
 */
import { Router } from 'express';
import { requirePermission } from '../../middleware/roleAuth.js';
import { diagnoseKeycloak } from '../../services/keycloakDiagnostic.js';

const router = Router();

router.post('/keycloak/diagnose', requirePermission('settings:write'), async (_req, res) => {
  try {
    res.json(await diagnoseKeycloak());
  } catch (error) {
    console.error('[KeycloakDiagnose] failed:', (error as Error).message);
    res.status(500).json({ error: 'Keycloak diagnostic failed' });
  }
});

export default router;
