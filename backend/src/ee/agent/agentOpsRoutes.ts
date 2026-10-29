// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6b) — operations, under /api/agent:
 *   POST /agents/:id/update { version }    order a PRECISE, signed release (the agent applies it only
 *                                          if its operator started it with --allow-remote-update)
 *   GET  /releases                         the verified releases CD serves
 *   GET  /services/:serviceId              read-only: the agents serving a service (the service page)
 *   GET  /domain-coverage[/:domainId]      read-only, admin: the deployments covering each domain (lot T1, derived)
 */
import { Router, type Response } from 'express';
import { z } from 'zod';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { adminOnly } from '../../middleware/adminOnly.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { listReleases, findRelease, compareVersions, isValidVersion } from './releases.js';
import { isOnline, send, agentHealth } from './agentRegistry.js';
import { coverageByDomain } from './domainCoverage.js';

const router = Router();
const Update = z.object({ version: z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/) }).strict();
const audit = (action: (typeof AuditAction)[keyof typeof AuditAction], id: string, userId?: string, name?: string) => logAudit({ action, category: AuditCategory.SYSTEM, resourceType: 'CertAgent', resourceId: id, resourceName: name ?? id, userId }).catch(() => {});
function fail(res: Response, e: unknown, what: string) {
  console.error(`[Agent] ${what} failed:`, (e as Error).message);
  return res.status(500).json({ error: `${what} failed` });
}
const agentRow = (id: string) => prisma.certConsumer.findFirst({ where: { id, backendId: { not: null } }, select: { id: true, name: true, revokedAt: true, agentPlatform: true, agentVersion: true } });

router.post('/agents/:id/update', requirePermission('settings:write'), adminOnly('order an agent update'), validateBody(Update), async (req, res) => {
  try {
    const { version } = req.body as z.infer<typeof Update>;
    const agent = await agentRow(req.params.id);
    if (!agent || agent.revokedAt) return res.status(404).json({ error: 'agent not found' });
    if (!agent.agentPlatform) return res.status(409).json({ error: 'the agent has not reported its platform yet' });
    // lot C3: an unparseable reported version never passes the anti-downgrade (it did: NaN comparisons)
    if (agent.agentVersion && !isValidVersion(agent.agentVersion)) return res.status(409).json({ error: `the agent reports an unparseable version (${String(agent.agentVersion).slice(0, 40)}) — update it locally` });
    if (!(await findRelease(version, agent.agentPlatform))) return res.status(404).json({ error: `no signed release ${version} for ${agent.agentPlatform}` });
    if (agent.agentVersion && compareVersions(version, agent.agentVersion) <= 0) return res.status(409).json({ error: `the agent already runs ${agent.agentVersion} (no downgrade)` });
    if (!isOnline(agent.id)) return res.status(409).json({ error: 'the agent is offline' });
    await prisma.certConsumer.update({ where: { id: agent.id }, data: { agentTargetVersion: version, agentTargetAt: new Date(), agentUpdateError: null } }); // lot C3: the order expires
    send(agent.id, { type: 'update', version });
    await audit(AuditAction.UPDATE, agent.id, req.session?.user?.id, `${agent.name} → ${version}`);
    res.status(202).json({ ok: true, version });
  } catch (e) { fail(res, e, 'Ordering the update'); }
});

router.get('/releases', requirePermission('settings:read'), async (_req, res) => {
  try { res.json(await listReleases()); } catch (e) { fail(res, e, 'Listing releases'); }
});

router.get('/services/:serviceId', requirePermission('services:read'), async (req, res) => { // lot C3: it had no access check
  try {
    const rows = await prisma.agentDeployment.findMany({ where: { serviceId: req.params.serviceId }, select: { id: true, names: true, lastError: true, lastNotAfter: true, consumer: { select: { id: true, name: true, revokedAt: true, lastUsedAt: true, agentVersion: true, agentUpdateError: true, custody: true } } } });
    res.json(rows.map((r) => ({ deploymentId: r.id, names: r.names, lastNotAfter: r.lastNotAfter, agent: { id: r.consumer.id, name: r.consumer.name, version: r.consumer.agentVersion, custody: r.consumer.custody, health: agentHealth(r.consumer, [r]) } })));
  } catch (e) { fail(res, e, 'Reading the service agents'); }
});

// Lot T1 — « an agent covers this domain », derived from the deployments' names (provisional until T2's domainId).
// Admin only, like every agent screen; a delegated account is refused (403 ADMIN_ONLY). Nothing written.
const coverageAdmin = adminOnly('see which certificate agents cover the domains');
router.get('/domain-coverage', requirePermission('settings:read'), coverageAdmin, async (_req, res) => {
  try { res.json(await coverageByDomain()); } catch (e) { fail(res, e, 'Reading the domain coverage'); }
});
router.get('/domain-coverage/:domainId', requirePermission('settings:read'), coverageAdmin, async (req, res) => {
  if (!z.guid().safeParse(req.params.domainId).success) return res.status(400).json({ error: 'invalid domain id' });
  try { res.json((await coverageByDomain())[req.params.domainId] ?? []); } catch (e) { fail(res, e, 'Reading the domain coverage'); }
});

export default router;
