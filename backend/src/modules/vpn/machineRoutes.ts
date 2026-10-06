// SPDX-License-Identifier: AGPL-3.0-or-later
/** /api/vpn/machines — machines outside the local network. The enrollment command leaves the API once. */
import { Router, type Response } from 'express';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import machineService, { MachineError } from './machineService.js';
import { EnrollMachineSchema } from './vpnSchemas.js';

const router = Router();

const STATUS: Record<MachineError['code'], number> = {
  VPN_NOT_READY: 409, NO_ENDPOINT: 409, NAME_TAKEN: 409, RANGE_FULL: 409, NOT_REVOKED: 409, NOT_FOUND: 404, HAS_BACKENDS: 409,
};

function fail(res: Response, error: unknown, what: string) {
  if (error instanceof MachineError) return res.status(STATUS[error.code]).json({ error: error.code, code: error.code, ...(error.backends ? { backends: error.backends } : {}) });
  console.error(`[VPN] ${what} failed:`, (error as Error).message);
  return res.status(500).json({ error: `${what} failed` });
}

router.get('/', requirePermission('settings:read'), async (_req, res) => {
  try { res.json(await machineService.list()); } catch (e) { fail(res, e, 'Listing machines'); }
});

router.post('/', requirePermission('settings:write'), validateBody(EnrollMachineSchema), async (req, res) => {
  try {
    const result = await machineService.enroll({ name: (req.body as { name: string }).name });
    await logAudit({ action: AuditAction.CREATE, category: AuditCategory.SYSTEM, resourceType: 'MeshNode', resourceId: result.machine.id,
      resourceName: result.machine.name, newState: result.machine, userId: req.session?.user?.id });
    res.setHeader('Cache-Control', 'no-store'); // the command carries the machine's private key
    res.status(201).json(result);
  } catch (e) { fail(res, e, 'Enrolling the machine'); }
});

router.post('/:id/check', requirePermission('settings:read'), async (req, res) => {
  try { res.json(await machineService.check(req.params.id)); } catch (e) { fail(res, e, 'Checking the machine'); }
});

router.post('/:id/revoke', requirePermission('settings:write'), async (req, res) => {
  try {
    const result = await machineService.revoke(req.params.id);
    await logAudit({ action: AuditAction.UPDATE, category: AuditCategory.SYSTEM, resourceType: 'MeshNode', resourceId: req.params.id,
      resourceName: result.machine?.name, newState: { status: 'REVOKED' }, userId: req.session?.user?.id });
    res.json(result);
  } catch (e) { fail(res, e, 'Revoking the machine'); }
});

router.delete('/:id', requirePermission('settings:write'), async (req, res) => {
  try {
    await machineService.remove(req.params.id);
    await logAudit({ action: AuditAction.DELETE, category: AuditCategory.SYSTEM, resourceType: 'MeshNode', resourceId: req.params.id,
      resourceName: req.params.id, userId: req.session?.user?.id });
    res.status(204).end();
  } catch (e) { fail(res, e, 'Removing the machine'); }
});

export default router;
