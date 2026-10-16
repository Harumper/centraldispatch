// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { AssignDomainSchema } from '../../schemas/misc.js';
import { scopedDomain } from '../../middleware/scopeGuards.js';
import { scopedDomainAssign } from '../../middleware/scopeBodyGuards.js';
import { validateTermination } from '../../services/traefik/dispatcherTls/validateTermination.js';
import { wafEnableRefusal } from '../../services/traefik/dispatcherTls/consistencyGuards.js';
import { logWafOutcome, reconcileDispatcherWaf } from '../../services/waf/domainWaf.js';

const router = Router();

// Get unassigned domains (for drag & drop)
router.get('/unassigned', async (req, res) => {
  try {
    const domains = await prisma.domain.findMany({
      where: { traefikId: null },
      orderBy: { name: 'asc' }
    });
    res.json(domains);
  } catch (error) {
    console.error('Error fetching unassigned domains:', error);
    res.status(500).json({ error: 'Failed to fetch domains' });
  }
});

// Assign domain to Traefik instance
router.patch('/:id/assign', scopedDomain, requirePermission('domains:write'), validateBody(AssignDomainSchema), scopedDomainAssign, async (req, res) => {
  try {
    const { id } = req.params;
    const { traefikId } = req.body;

    // Get previous domain to check old traefik assignment
    const previousDomain = await prisma.domain.findUnique({
      where: { id },
      select: { traefikId: true, name: true, tlsTermination: true, dispatcherCustody: true, certificateType: true, certMode: true, wafEnabled: true }
    });
    if (!previousDomain) return res.status(404).json({ error: 'Domain not found' });

    // Track 1 lot 2: a domain whose TLS ends on its Dispatcher must stay eligible on the target —
    // the same check as the domain update, never a silent fallback to the Master by the generator.
    const termination = await validateTermination({ ...previousDomain, traefikId: traefikId ?? null, domainId: id });
    if (!termination.ok) {
      return res.status(400).json({ error: `Reassigning would break this domain's TLS termination: ${termination.error}`, code: 'TERMINATION_INVALID_AFTER_ASSIGN' });
    }

    // Validate: If assigning to a Dispatcher with a parent (internal dispatcher),
    // the domain should not already be assigned to the parent Master
    // This would create duplicate routes
    if (traefikId) {
      const targetInstance = await prisma.traefikInstance.findUnique({
        where: { id: traefikId },
        select: { id: true, role: true, parentId: true, name: true }
      });

      if (targetInstance?.parentId) {
        // Assigning to an internal dispatcher - check if domain is on parent
        const parentDomains = await prisma.domain.findMany({
          where: { traefikId: targetInstance.parentId },
          select: { name: true }
        });
        const domainOnParent = parentDomains.find(d => d.name === previousDomain?.name);
        if (domainOnParent) {
          return res.status(400).json({
            error: `Domain ${previousDomain!.name} is already assigned to parent Master. Remove it from Master first.`,
            code: 'DOMAIN_ON_PARENT'
          });
        }
      }

      if (targetInstance?.role === 'MASTER') {
        // Assigning to a Master - check if domain is on any of its children
        const childDomains = await prisma.domain.findMany({
          where: {
            traefik: { parentId: traefikId }
          },
          select: { name: true, traefik: { select: { name: true } } }
        });
        const domainOnChild = childDomains.find(d => d.name === previousDomain?.name);
        if (domainOnChild) {
          return res.status(400).json({
            error: `Domain ${previousDomain!.name} is already assigned to child dispatcher ${domainOnChild.traefik!.name}. Remove it from child first.`,
            code: 'DOMAIN_ON_CHILD'
          });
        }
      }
    }

    // Brique 4: a WAF domain keeps its WAF — only on an internal Dispatcher, never a silent loss of filtering.
    if (previousDomain.wafEnabled && traefikId !== previousDomain.traefikId) {
      const target = traefikId ? await prisma.traefikInstance.findUnique({ where: { id: traefikId }, select: { role: true, parentId: true, wafEnabled: true } }) : null;
      if (!target || target.role !== 'DISPATCHER' || !target.parentId) return res.status(400).json({ error: 'This domain has its WAF on: it can only move to a Dispatcher behind a Master — turn its WAF off first', code: 'WAF_NEEDS_INTERNAL_DISPATCHER' });
      const conflict = target.wafEnabled ? null : await wafEnableRefusal(traefikId);
      if (conflict) return res.status(409).json(conflict);
    }

    const domain = await prisma.domain.update({
      where: { id },
      data: { traefikId },
      include: {
        traefik: { select: { id: true, name: true } }
      }
    });

    // Brique 4: the WAF containers follow — the old Dispatcher may lose its last WAF domain, the new one gain its first
    if (previousDomain.wafEnabled && traefikId !== previousDomain.traefikId) {
      for (const [inst, change] of [[previousDomain.traefikId, 'off'], [traefikId, 'on']] as const) if (inst) logWafOutcome(inst, await reconcileDispatcherWaf(inst, change));
    }

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.DOMAIN,
      resourceType: 'Domain',
      resourceId: domain.id,
      resourceName: domain.name,
      message: `Assigned to Traefik: ${domain.traefik?.name || 'unassigned'}`,
      userId: req.session?.user?.id
    });

    // Auto-apply config for new Traefik instance
    if (traefikId) {
      traefikService.autoApplyConfig(traefikId).catch(err => {
        console.error('[Domain Assign] Auto-apply failed:', err);
      });
    }

    // Auto-apply config for old Traefik instance if it was different
    if (previousDomain?.traefikId && previousDomain.traefikId !== traefikId) {
      traefikService.autoApplyConfig(previousDomain.traefikId).catch(err => {
        console.error('[Domain Assign] Auto-apply old traefik failed:', err);
      });
    }

    res.json(domain);
  } catch (error) {
    console.error('Error assigning domain:', error);
    res.status(500).json({ error: 'Failed to assign domain' });
  }
});

export default router;
