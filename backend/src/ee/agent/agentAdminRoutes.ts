// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6) — administration, under /api/agent (lot T6b: an admin, a global operator, or a scoped
 * operator under the 1:1 rule — agentGuards.ts, first in each chain; certificates:*):
 *   POST /backends/:backendId/registration       one-time registration command (nonce shown ONCE)
 *   GET  /agents · GET /agents/:id                identity, version, host, online, perimeter, deployments
 *   PUT  /agents/:id/domains { domainIds }        broker perimeter
 *   POST /agents/:id/revoke                       certificate refused from now on, channel cut
 *   POST /agents/:id/deployments · PUT|DELETE /agents/:id/deployments/:depId
 * Lot UI-4b: each deployment says whether it
 * fell outside a narrowed perimeter (`outOfPerimeter`: nothing issued nor pushed for it any more).
 */
import { Router, type Response } from 'express';
import { z } from 'zod';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { agentReader, agentByBackend, agentById, scopedPerimeterBody, scopedDeploymentBody, accessOf } from './agentGuards.js';
import { mayManageAgent } from './operatorScope.js';
import { allDomainNames } from '../../services/certSocle/domainOwnership.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { setDomains, revokeConsumer, ConsumerError } from '../delegation/certBroker/consumerService.js';
import { mint, BackendNotFoundError } from './registrationService.js';
import { createDeployment, updateDeployment, deleteDeployment, outsidePerimeter, DeploymentError } from './deploymentService.js';
import { syncAgentTransportSoon } from './agentTransport.js'; // brique 3 Part B
import { isOnline, pushConfig, cut, agentHealth } from './agentRegistry.js';
import { availableFor } from './releases.js';
import { reconcileCentral } from './centralService.js';

const router = Router();
const Domains = z.object({ domainIds: z.array(z.guid()).max(200) }).strict();
const Deployment = z.object({
  names: z.array(z.string().min(1).max(253)).min(1).max(20), certPath: z.string().max(512), keyPath: z.string().max(512),
  reloadKind: z.enum(['NONE', 'DOCKER_SIGNAL', 'DOCKER_RESTART', 'SYSTEMD_RELOAD', 'SYSTEMD_RESTART', 'COMMAND']),
  reloadTarget: z.string().max(128).nullable().optional(), reloadArgs: z.array(z.string().max(256)).max(16).optional(),
  checkAddress: z.string().max(260).nullable().optional(), serviceId: z.guid().nullable().optional(),
  domainId: z.guid().nullable().optional(), // lot T3.1: attached from this domain (else derived from the names)
}).strict();
const STATUS: Record<string, number> = { NOT_FOUND: 404, INVALID: 400, OUT_OF_PERIMETER: 403, UNKNOWN_DOMAIN: 400, MANAGED: 409, NAME_TAKEN: 409, DOMAIN_TAKEN: 409 };
const view = { id: true, name: true, custody: true, backendId: true, revokedAt: true, lastUsedAt: true, agentVersion: true, agentHost: true, agentPlatform: true, agentTargetVersion: true, agentUpdateError: true, agentCertExpiresAt: true, createdAt: true, backend: { select: { id: true, name: true, host: true } }, domains: { select: { domain: { select: { id: true, name: true } } } }, agentDeployments: { orderBy: { createdAt: 'asc' as const } } } as const;

function fail(res: Response, e: unknown, what: string) {
  if (e instanceof DeploymentError || e instanceof ConsumerError) return res.status(STATUS[e.code] ?? 400).json({ error: e.message, code: e.code });
  if (e instanceof BackendNotFoundError) return res.status(404).json({ error: 'backend not found' });
  console.error(`[Agent] ${what} failed:`, (e as Error).message);
  return res.status(500).json({ error: `${what} failed` });
}
const audit = (action: (typeof AuditAction)[keyof typeof AuditAction], id: string, userId?: string) => logAudit({ action, category: AuditCategory.SYSTEM, resourceType: 'CertAgent', resourceId: id, resourceName: id, userId }).catch(() => {});
type Row = { id: string; revokedAt: Date | null; lastUsedAt: Date | null; agentUpdateError: string | null; agentPlatform: string | null; domains: Array<{ domain: { id: string; name: string } }>; agentDeployments: Array<{ id: string; names: string[]; lastError: string | null }> };
const shape = async <R extends Row>(r: R, all: string[]) => {
  const outside = new Set(outsidePerimeter(r.agentDeployments, r.domains.map((d) => d.domain.name), all)); // lot UI-4b
  return { ...r, domains: r.domains.map((d) => d.domain), agentDeployments: r.agentDeployments.map((d) => ({ ...d, outOfPerimeter: outside.has(d.id) })), online: isOnline(r.id), health: agentHealth(r, r.agentDeployments), availableVersion: await availableFor(r.agentPlatform) };
};
async function agentOr404(id: string, res: Response) {
  const row = await prisma.certConsumer.findFirst({ where: { id, backendId: { not: null } }, select: { id: true } });
  if (!row) res.status(404).json({ error: 'agent not found' });
  return row;
}

router.post('/backends/:backendId/registration', agentByBackend, requirePermission('certificates:write'), async (req, res) => {
  try { const out = await mint(req.params.backendId); await audit(AuditAction.CREATE, out.consumerId, req.session?.user?.id); res.status(201).set('Cache-Control', 'no-store').json(out); } catch (e) { fail(res, e, 'Minting the registration'); }
});
router.get('/agents', agentReader, requirePermission('certificates:read'), async (req, res) => {
  try {
    const all = await allDomainNames();
    const rows = await prisma.certConsumer.findMany({ where: { backendId: { not: null } }, select: view, orderBy: { createdAt: 'asc' } });
    const mine = accessOf(req).kind === 'all' ? rows : (await Promise.all(rows.map(async (r) => ((await mayManageAgent(req, r.backendId as string)) ? r : null)))).filter((r): r is (typeof rows)[number] => !!r); // lot T6b
    res.json(await Promise.all(mine.map((r) => shape(r, all))));
  } catch (e) { fail(res, e, 'Listing agents'); }
});
router.get('/agents/:id', agentById, requirePermission('certificates:read'), async (req, res) => {
  try { const row = await prisma.certConsumer.findFirst({ where: { id: req.params.id, backendId: { not: null } }, select: view }); return row ? res.json(await shape(row, await allDomainNames())) : res.status(404).json({ error: 'agent not found' }); } catch (e) { fail(res, e, 'Reading the agent'); }
});
router.put('/agents/:id/domains', agentById, requirePermission('certificates:write'), validateBody(Domains), scopedPerimeterBody, async (req, res) => {
  try {
    if (!(await agentOr404(req.params.id, res))) return;
    const after = await setDomains(req.params.id, (req.body as z.infer<typeof Domains>).domainIds);
    await audit(AuditAction.UPDATE, req.params.id, req.session?.user?.id);
    await pushConfig(req.params.id);
    reconcileCentral(req.params.id).catch(() => {}); // lot C3: a deployment outside the narrowed perimeter records why and is no longer pushed
    const deployments = await prisma.agentDeployment.findMany({ where: { consumerId: req.params.id }, select: { id: true, names: true } });
    res.json({ ok: true, outOfPerimeter: outsidePerimeter(deployments, after.domains.map((d) => d.name), await allDomainNames()) }); // lot UI-4b: said at once
  } catch (e) { fail(res, e, 'Setting the perimeter'); }
});
router.post('/agents/:id/revoke', agentById, requirePermission('certificates:write'), async (req, res) => {
  try { if (!(await agentOr404(req.params.id, res))) return; await revokeConsumer(req.params.id); cut(req.params.id); syncAgentTransportSoon(); await audit(AuditAction.UPDATE, req.params.id, req.session?.user?.id); res.json({ ok: true }); } catch (e) { fail(res, e, 'Revoking the agent'); }
});
router.post('/agents/:id/deployments', agentById, requirePermission('certificates:write'), validateBody(Deployment), scopedDeploymentBody, async (req, res) => {
  try { if (!(await agentOr404(req.params.id, res))) return; const out = await createDeployment(req.params.id, req.body as z.infer<typeof Deployment>); await audit(AuditAction.CREATE, out.id, req.session?.user?.id); await pushConfig(req.params.id); syncAgentTransportSoon(); reconcileCentral(req.params.id).catch(() => {}); /* CENTRAL, always: issue what it lacks, then push */ res.status(201).json(out); } catch (e) { fail(res, e, 'Creating the deployment'); }
});
router.put('/agents/:id/deployments/:depId', agentById, requirePermission('certificates:write'), validateBody(Deployment), scopedDeploymentBody, async (req, res) => {
  try { const out = await updateDeployment(req.params.id, req.params.depId, req.body as z.infer<typeof Deployment>); await audit(AuditAction.UPDATE, out.id, req.session?.user?.id); await pushConfig(req.params.id); syncAgentTransportSoon(); reconcileCentral(req.params.id).catch(() => {}); /* CENTRAL, always: issue what it lacks, then push */ res.json(out); } catch (e) { fail(res, e, 'Updating the deployment'); }
});
router.delete('/agents/:id/deployments/:depId', agentById, requirePermission('certificates:write'), async (req, res) => {
  try { await deleteDeployment(req.params.id, req.params.depId); await audit(AuditAction.DELETE, req.params.depId, req.session?.user?.id); await pushConfig(req.params.id); syncAgentTransportSoon(); res.status(204).end(); } catch (e) { fail(res, e, 'Deleting the deployment'); }
});

export default router;
