// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * /api/vpn/backends — the remote backend lifecycle (the machine behind it is internal).
 * The enrollment response carries the one-time command (machine private key): no-store.
 */
import { Router, type Request, type Response } from 'express';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import remoteBackends, { RemoteBackendError } from './remoteBackendService.js';
import { MachineError } from './machineService.js';
import { RemoteBackendCreateSchema, RemoteTestSchema } from './vpnSchemas.js';

const router = Router();

const STATUS: Record<RemoteBackendError['code'] | MachineError['code'], number> = {
  NOT_FOUND: 404, NOT_REMOTE: 409, NAME_TAKEN: 409, HAS_SERVICES: 409,
  VPN_NOT_READY: 409, NO_ENDPOINT: 409, RANGE_FULL: 409,
};

function fail(res: Response, error: unknown, what: string) {
  if (error instanceof RemoteBackendError || error instanceof MachineError) {
    const services = error instanceof RemoteBackendError && error.services ? { services: error.services, hint: 'Detach it from these services first, or cut its VPN access.' } : {};
    return res.status(STATUS[error.code]).json({ error: error.code, code: error.code, ...services });
  }
  console.error(`[VPN] ${what} failed:`, (error as Error).message);
  return res.status(500).json({ error: `${what} failed` });
}

type Action = (typeof AuditAction)[keyof typeof AuditAction];
const audit = (req: Request, action: Action, id: string, name: string, state?: object) =>
  logAudit({ action, category: AuditCategory.SYSTEM, resourceType: 'RemoteBackend', resourceId: id, resourceName: name, newState: state, userId: req.session?.user?.id });

router.post('/', requirePermission('backends:write'), validateBody(RemoteBackendCreateSchema), async (req, res) => {
  try {
    const result = await remoteBackends.enroll(req.body as { name: string; description?: string | null; tags?: string[] });
    await audit(req, AuditAction.CREATE, result.backend.id, result.backend.name, { host: result.backend.host, remote: true });
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json(result);
  } catch (e) { fail(res, e, 'Enrolling the remote backend'); }
});

router.get('/:id', requirePermission('backends:read'), async (req, res) => {
  try { res.json(await remoteBackends.state(req.params.id)); } catch (e) { fail(res, e, 'Reading the remote backend'); }
});

router.post('/:id/check', requirePermission('backends:read'), async (req, res) => {
  try { res.json(await remoteBackends.check(req.params.id)); } catch (e) { fail(res, e, 'Checking the remote backend'); }
});

router.post('/:id/test', requirePermission('backends:read'), validateBody(RemoteTestSchema), async (req, res) => {
  try { res.json(await remoteBackends.test(req.params.id, (req.body as { port: number }).port)); } catch (e) { fail(res, e, 'Testing the remote backend'); }
});

router.post('/:id/cut', requirePermission('backends:write'), async (req, res) => {
  try {
    const state = await remoteBackends.cut(req.params.id);
    await audit(req, AuditAction.UPDATE, req.params.id, req.params.id, { vpnAccess: 'cut' });
    res.json(state);
  } catch (e) { fail(res, e, 'Cutting the VPN access'); }
});

router.delete('/:id', requirePermission('backends:delete'), async (req, res) => {
  try {
    await remoteBackends.remove(req.params.id);
    await audit(req, AuditAction.DELETE, req.params.id, req.params.id);
    res.json({ message: 'Remote backend deleted' });
  } catch (e) { fail(res, e, 'Deleting the remote backend'); }
});

export default router;
