// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** /api/vpn — mounted only when VPN_ENABLED=true (index.ts). Never returns a private key. */
import { Router } from 'express';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import vpnService, { VpnSaveError } from './vpnService.js';
import { StackError } from './vpnStack.js';
import { SaveVpnSettingsSchema, PreflightSchema, EndpointCheckSchema } from './vpnSchemas.js';
import { checkEndpoint } from './endpointCheck.js';

const router = Router();

router.get('/', requirePermission('settings:read'), async (req, res) => {
  try {
    // req.hostname: the host the browser used (nginx forwards Host) — the best hint of this server's zone.
    res.json(await vpnService.getView(req.hostname));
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
    const { cidr, publicHost } = req.body as { cidr: string; publicHost?: string | null };
    const view = await vpnService.save({ cidr, publicHost: publicHost ?? null });
    await logAudit({
      action: AuditAction.UPDATE, category: AuditCategory.SYSTEM, resourceType: 'VpnSettings', resourceId: 'vpn',
      resourceName: 'VPN', newState: { cidr: view.cidr, publicHost: view.publicHost }, userId: req.session?.user?.id,
    });
    res.json(view);
  } catch (error) {
    if (error instanceof VpnSaveError && error.code === 'RANGE_LOCKED') {
      return res.status(409).json({ error: 'The VPN range is locked: remote backends exist', code: error.code });
    }
    if (error instanceof VpnSaveError) return res.status(400).json({ error: 'Invalid VPN range', code: error.code, preflight: error.preflight });
    console.error('[VPN] Save failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to save VPN settings' });
  }
});

router.post('/endpoint-check', requirePermission('settings:read'), validateBody(EndpointCheckSchema), async (req, res) => {
  try {
    res.json(await checkEndpoint((req.body as { host: string }).host));
  } catch (error) {
    console.error('[VPN] Endpoint check failed:', (error as Error).message);
    res.status(500).json({ error: 'Endpoint check failed' });
  }
});

/** « VPN service » switch: CentralDispatch creates/starts or stops/removes the node + relay containers. */
router.post('/start', requirePermission('settings:write'), async (_req, res) => {
  try {
    res.json(await vpnService.start());
  } catch (error) {
    if (error instanceof VpnSaveError) return res.status(409).json({ error: 'Activate the VPN first', code: error.code });
    if (error instanceof StackError) return res.status(502).json({ error: error.message, code: `STACK_${error.code}` });
    console.error('[VPN] Start failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to start the VPN service' });
  }
});

router.post('/stop', requirePermission('settings:write'), async (_req, res) => {
  try {
    res.json(await vpnService.stop());
  } catch (error) {
    console.error('[VPN] Stop failed:', (error as Error).message);
    res.status(502).json({ error: (error as Error).message, code: 'STACK_DOCKER' });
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
