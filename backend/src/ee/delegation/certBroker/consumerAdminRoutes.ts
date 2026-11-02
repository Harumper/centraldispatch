// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Cert broker (lot 4) — administration of the consumers, admin only (settings:*). The secret is
 * returned ONCE, at creation and at rotation. A CLIENT or scoped account never reaches this (gate).
 *   GET  /cert-consumers                     PUT  /cert-consumers/:id/domains { domainIds }
 *   POST /cert-consumers { name, domainIds, custody? }   POST /cert-consumers/:id/rotate | /revoke
 *   GET  /cert-consumers/refusals            (lot UI-4a: the broker's 403s outside a perimeter)
 * Lot UI-4a: machine identities and their perimeters are an ADMIN's — 403 ADMIN_ONLY for any other role.
 */
import { Router, type Response } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../../middleware/roleAuth.js';
import { adminOnly } from '../../../middleware/adminOnly.js';
import { validateBody } from '../../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../../utils/audit.js';
import { setDomains, revokeConsumer, ConsumerError } from '../../machineIdentity/identityService.js';
import { createConsumer, listConsumers, rotateSecret, brokerRefusals } from './consumerService.js';
import { cut } from '../../agent/agentRegistry.js';

const router = Router();
const admin = adminOnly('manage the certificate consumers (machine identities and their perimeters)');
const Create = z.object({ name: z.string().min(1).max(80).regex(/^[\w.@ -]+$/), domainIds: z.array(z.guid()).min(1).max(200), custody: z.enum(['ISOLATED', 'CENTRAL']).optional() }).strict();
const Domains = z.object({ domainIds: z.array(z.guid()).min(1).max(200) }).strict();
const STATUS: Record<ConsumerError['code'], number> = { NOT_FOUND: 404, UNKNOWN_DOMAIN: 400, NAME_TAKEN: 409, MANAGED: 409, REVOKED: 409 };

function fail(res: Response, e: unknown, what: string) {
  if (e instanceof ConsumerError) return res.status(STATUS[e.code]).json({ error: e.message, code: e.code });
  console.error(`[CertBroker] ${what} failed:`, (e as Error).message);
  return res.status(500).json({ error: `${what} failed` });
}
const audit = (action: (typeof AuditAction)[keyof typeof AuditAction], id: string, userId?: string) => logAudit({ action, category: AuditCategory.SYSTEM, resourceType: 'CertConsumer', resourceId: id, resourceName: id, userId }).catch(() => {});

router.get('/cert-consumers', requirePermission('settings:read'), admin, async (_req, res) => {
  try { res.json(await listConsumers()); } catch (e) { fail(res, e, 'Listing consumers'); }
});
router.get('/cert-consumers/refusals', requirePermission('settings:read'), admin, async (_req, res) => {
  try { res.json(await brokerRefusals()); } catch (e) { fail(res, e, 'Listing the broker refusals'); }
});
router.post('/cert-consumers', requirePermission('settings:write'), admin, validateBody(Create), async (req, res) => {
  try {
    const out = await createConsumer(req.body as z.infer<typeof Create>);
    await audit(AuditAction.CREATE, out.username, req.session?.user?.id);
    res.status(201).set('Cache-Control', 'no-store').json(out);
  } catch (e) { fail(res, e, 'Creating the consumer'); }
});
router.put('/cert-consumers/:id/domains', requirePermission('settings:write'), admin, validateBody(Domains), async (req, res) => {
  try { const out = await setDomains(req.params.id, (req.body as z.infer<typeof Domains>).domainIds); await audit(AuditAction.UPDATE, req.params.id, req.session?.user?.id); res.json(out); } catch (e) { fail(res, e, 'Setting the perimeter'); }
});
router.post('/cert-consumers/:id/rotate', requirePermission('settings:write'), admin, async (req, res) => {
  try { const out = await rotateSecret(req.params.id); await audit(AuditAction.UPDATE, req.params.id, req.session?.user?.id); res.set('Cache-Control', 'no-store').json(out); } catch (e) { fail(res, e, 'Rotating the secret'); }
});
router.post('/cert-consumers/:id/revoke', requirePermission('settings:write'), admin, async (req, res) => {
  try { const out = await revokeConsumer(req.params.id); cut(req.params.id); /* lot C3: an agent's live channel too */ await audit(AuditAction.UPDATE, req.params.id, req.session?.user?.id); res.json(out); } catch (e) { fail(res, e, 'Revoking the consumer'); }
});

export default router;
