// SPDX-License-Identifier: AGPL-3.0-or-later
/** /api/vpn — mounted only when VPN_ENABLED=true (index.ts). Never returns a private key. */
import { Router } from 'express';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import vpnService, { VpnSaveError } from './vpnService.js';
import { SaveVpnSettingsSchema, PreflightSchema } from './vpnSchemas.js';

const router = Router();

router.get('/', requirePermission('settings:read'), async (_req, res) => {
  try {
    res.json(await vpnService.getView());
  } catch (error) {
    console.error('[VPN] Read failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to read VPN settings' });
  }
});

router.post('/preflight', requirePermission('settings:read'), validateBody(PreflightSchema), async (req, res) => {
  try {
    res.json(await vpnService.preflight((req.body as { cidr: string }).cidr));
  } catch (error) {
    console.error('[VPN] Preflight failed:', (error as Error).message);
    res.status(500).json({ error: 'Preflight failed' });
  }
});

router.put('/', requirePermission('settings:write'), validateBody(SaveVpnSettingsSchema), async (req, res) => {
  try {
    const { cidr, publicEndpoint } = req.body as { cidr: string; publicEndpoint?: string | null };
    const view = await vpnService.save({ cidr, publicEndpoint: publicEndpoint ?? null });
    await logAudit({
      action: AuditAction.UPDATE, category: AuditCategory.SYSTEM, resourceType: 'VpnSettings', resourceId: 'vpn',
      resourceName: 'VPN', newState: { cidr: view.cidr, publicEndpoint: view.publicEndpoint }, userId: req.session?.user?.id,
    });
    res.json(view);
  } catch (error) {
    if (error instanceof VpnSaveError && error.code === 'RANGE_LOCKED') {
      return res.status(409).json({ error: 'The VPN range is locked: machines are enrolled', code: error.code });
    }
    if (error instanceof VpnSaveError) return res.status(400).json({ error: 'Invalid VPN range', code: error.code, preflight: error.preflight });
    console.error('[VPN] Save failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to save VPN settings' });
  }
});

router.post('/reload', requirePermission('settings:write'), async (_req, res) => {
  try {
    res.json(await vpnService.reload());
  } catch (error) {
    console.error('[VPN] Reload failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to reload the VPN node' });
  }
});

export default router;
