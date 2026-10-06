// SPDX-License-Identifier: AGPL-3.0-or-later
/** /api/vpn/backends — create and test off-LAN backends (machines enrolled in the VPN). */
import { Router, type Response } from 'express';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import offlanBackends, { OffLanError } from './offlanBackendService.js';
import { OffLanTestSchema, OffLanCreateSchema } from './vpnSchemas.js';

const router = Router();

const STATUS: Record<OffLanError['code'], number> = {
  MACHINE_NOT_FOUND: 404, MACHINE_REVOKED: 409, MACHINE_NOT_ACTIVE: 409, BACKEND_EXISTS: 409, NAME_TAKEN: 409,
};

function fail(res: Response, error: unknown, what: string) {
  if (error instanceof OffLanError) {
    return res.status(STATUS[error.code]).json({ error: error.code, code: error.code, ...(error.backendId ? { backendId: error.backendId } : {}) });
  }
  console.error(`[VPN] ${what} failed:`, (error as Error).message);
  return res.status(500).json({ error: `${what} failed` });
}

router.post('/test', requirePermission('backends:read'), validateBody(OffLanTestSchema), async (req, res) => {
  try { res.json(await offlanBackends.test(req.body as { meshNodeId: string; port: number })); } catch (e) { fail(res, e, 'Testing the off-LAN backend'); }
});

router.post('/', requirePermission('backends:write'), validateBody(OffLanCreateSchema), async (req, res) => {
  try {
    const backend = await offlanBackends.create(req.body as { meshNodeId: string; name: string; description?: string | null; tags?: string[] });
    await logAudit({ action: AuditAction.CREATE, category: AuditCategory.SYSTEM, resourceType: 'Backend', resourceId: backend.id,
      resourceName: backend.name, newState: backend, userId: req.session?.user?.id });
    res.status(201).json(backend);
  } catch (e) { fail(res, e, 'Creating the off-LAN backend'); }
});

export default router;
