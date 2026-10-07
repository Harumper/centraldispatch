// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * /api/vpn/backends — the remote backend lifecycle (the machine behind it is internal).
 * The enrollment response carries a single-use enrollment link (10 min): no-store.
 */
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { requirePermission, requireRole } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import remoteBackends, { RemoteBackendError } from './remoteBackendService.js';
import { MachineError } from './machineService.js';
import throwaway, { ThrowawayError } from './throwawayService.js';
import { throwawayResponse } from './throwawayResponse.js';
import { RemoteBackendCreateSchema, RemoteTestSchema, remoteNameProblem } from './vpnSchemas.js';

const router = Router();

const STATUS: Record<RemoteBackendError['code'] | MachineError['code'] | ThrowawayError['code'], number> = {
  NOT_FOUND: 404, NOT_REMOTE: 409, NAME_TAKEN: 409, HAS_SERVICES: 409, NOT_PENDING: 409,
  VPN_NOT_READY: 409, NO_ENDPOINT: 409, RANGE_FULL: 409, PENDING_POOL_FULL: 503,
};

function fail(res: Response, error: unknown, what: string) {
  if (error instanceof RemoteBackendError || error instanceof MachineError || error instanceof ThrowawayError) {
    const services = error instanceof RemoteBackendError && error.services ? { services: error.services, hint: 'Detach it from these services first, or cut its VPN access.' } : {};
    return res.status(STATUS[error.code]).json({ error: error.code, code: error.code, ...services });
  }
  console.error(`[VPN] ${what} failed:`, (error as Error).message);
  return res.status(500).json({ error: `${what} failed` });
}

type Action = (typeof AuditAction)[keyof typeof AuditAction];
const audit = (req: Request, action: Action, id: string, name: string, state?: object) =>
  logAudit({ action, category: AuditCategory.SYSTEM, resourceType: 'RemoteBackend', resourceId: id, resourceName: name, newState: state, userId: req.session?.user?.id });

const NAME_REASON = {
  EMPTY: 'A name is required', TOO_LONG: 'At most 63 characters',
  BAD_START: 'Must start with a letter or a digit', BAD_CHARS: 'Only letters, digits, dot, dash or underscore',
} as const;

/** Before the generic body check: an invalid name answers WHY (the wizard shows it under the field). */
const checkName: RequestHandler = (req, res, next) => {
  const reason = remoteNameProblem((req.body as { name?: unknown } | undefined)?.name);
  if (!reason) return next();
  res.status(400).json({ error: `Invalid name — ${NAME_REASON[reason]}`, code: 'INVALID_NAME', field: 'name', reason });
};

/**
 * The URL the machine fetches from: the first HTTPS one among the address the admin is using
 * and FRONTEND_URL (the compose default is the LAN http address), else the admin's address.
 */
function enrollBaseUrl(req: Request): string {
  const candidates = [req.get('origin'), process.env.FRONTEND_URL].map((u) => u?.trim()).filter((u): u is string => !!u);
  const base = candidates.find((u) => u.startsWith('https://')) ?? candidates[0] ?? `${req.protocol}://${req.get('host')}`;
  return base.replace(/\/+$/, '');
}

router.post('/', requirePermission('backends:write'), checkName, validateBody(RemoteBackendCreateSchema), async (req, res) => {
  try {
    const result = await remoteBackends.enroll(req.body as { name: string; description?: string | null; tags?: string[]; enrollment?: 'link' | 'throwaway' }, enrollBaseUrl(req));
    await audit(req, AuditAction.CREATE, result.backend.id, result.backend.name, { host: result.backend.host, remote: true });
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json(result);
  } catch (e) { fail(res, e, 'Enrolling the remote backend'); }
});

router.post('/:id/enrollment', requirePermission('backends:write'), async (req, res) => {
  try {
    const enrollment = await remoteBackends.relaunch(req.params.id, enrollBaseUrl(req));
    await audit(req, AuditAction.UPDATE, req.params.id, req.params.id, { enrollment: 'relaunched' });
    res.setHeader('Cache-Control', 'no-store');
    res.json(enrollment);
  } catch (e) { fail(res, e, 'Relaunching the enrollment'); }
});

/** Throwaway-identity enrollment (v2): ADMIN only — the response carries a short-lived identity. A new one supersedes the old. */
router.post('/:id/throwaway', requireRole('ADMIN'), async (req, res) => {
  try {
    const m = await throwaway.mint(req.params.id);
    await audit(req, AuditAction.UPDATE, req.params.id, m.nodeName, { throwawayEnrollment: m.sessionId, pendingIp: m.pendingIp });
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json(throwawayResponse(m));
  } catch (e) { fail(res, e, 'Creating the enrollment session'); }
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
