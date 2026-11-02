// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { localZoneNames, withLocalZone } from '../../services/dns/localZoneMarker.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateDomainSchema, UpdateDomainSchema } from '../../schemas/domain.js';
import { resolveCertMode } from '../../services/acme/certMode.js';
import { validateDirectIssuance, isInternalName } from '../../services/acme/directIssuance.js';
import { validateTermination } from '../../services/traefik/dispatcherTls/validateTermination.js';
import { custodyDecision } from '../../services/traefik/dispatcherTls/consistencyGuards.js';
import { custodyByMode } from '../../services/traefik/custodyByMode.js';
import { logWafOutcome, reconcileDispatcherWaf } from '../../services/waf/domainWaf.js';
import { masterSideConflict } from '../../services/traefik/dispatcherTls/http01Guard.js';
import { terminationChangeRefusal } from '../../middleware/terminationGuard.js';
import { createDomainWithSetup, LOCAL_SUFFIX_WARNING, type CreateDomainInput } from '../../services/domainCreation.js';
import { UpdateDomainPositionSchema } from '../../schemas/misc.js';
import { scopeFor, scopeWhere, withScope } from '../../utils/scope.js';
import { clientViews } from '../../eeRegistry.js';
import { scopedDomain } from '../../middleware/scopeGuards.js';
import { scopedDomainCreate, scopedDomainUpdate } from '../../middleware/scopeBodyGuards.js';
import { domainCascade, purgeDetachedBackends } from '../../utils/scopeCascade.js';

const router = Router();

// Q1 extraction: the POST logic (and its warning text) lives in services/domainCreation.
export { LOCAL_SUFFIX_WARNING };

// Get all domains
router.get('/', async (req, res) => {
  try {
    const { traefikId, syncStatus } = req.query;

    const where: Prisma.DomainWhereInput = {};
    if (traefikId) where.traefikId = String(traefikId);
    if (syncStatus) where.syncStatus = syncStatus as Prisma.EnumDomainSyncStatusFilter;
    const scope = await scopeFor(req);

    const domains = await prisma.domain.findMany({
      where: withScope(where, scopeWhere.domain(scope)),
      include: {
        traefik: {
          select: { id: true, name: true, role: true }
        },
        routes: true,
        dynHost: {
          select: { id: true, enabled: true, lastIp: true, lastUpdate: true, lastError: true, provider: true }
        },
        _count: {
          select: { records: true, routes: true }
        }
      },
      orderBy: { name: 'asc' }
    });

    // Split-DNS S2: one Technitium round-trip for the whole list.
    const zones = await localZoneNames();
    const body = domains.map(d => withLocalZone(d, zones));
    res.json(scope ? clientViews().redactDeep(body) : body);
  } catch (error) {
    console.error('Error fetching domains:', error);
    res.status(500).json({ error: 'Failed to fetch domains' });
  }
});

// Get domain by ID
router.get('/:id', async (req, res) => {
  try {
    const scope = await scopeFor(req);
    const domain = await prisma.domain.findFirst({
      where: withScope({ id: req.params.id }, scopeWhere.domain(scope)), // out of scope = not found (no oracle)
      include: {
        traefik: true,
        records: true,
        routes: true,
        dnsCredential: {
          select: { id: true, name: true, provider: true, endpoint: true }
        },
        // L3: direct-issuance credential (null = hub delegation)
        acmeCredential: {
          select: { id: true, name: true, provider: true }
        }
      }
    });

    if (!domain) {
      return res.status(404).json({ error: 'Domain not found' });
    }

    const body = withLocalZone(domain, await localZoneNames());
    res.json(scope ? clientViews().redactDeep(body) : body);
  } catch (error) {
    console.error('Error fetching domain:', error);
    res.status(500).json({ error: 'Failed to fetch domain' });
  }
});

// Create domain
router.post('/', requirePermission('domains:write'), validateBody(CreateDomainSchema), scopedDomainCreate, async (req, res) => {
  try {
    const result = await createDomainWithSetup(req.body as CreateDomainInput, req.session?.user?.id);
    if (!result.ok) return res.status(400).json({ error: result.error });
    res.status(201).json(result.body);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return res.status(400).json({ error: 'Domain already exists' });
    }
    console.error('Error creating domain:', error);
    res.status(500).json({ error: 'Failed to create domain' });
  }
});

// Update domain
router.put('/:id', scopedDomain, requirePermission('domains:write'), validateBody(UpdateDomainSchema), scopedDomainUpdate, async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const previous = await prisma.domain.findUnique({ where: { id } });
    if (!previous) {
      return res.status(404).json({ error: 'Domain not found' });
    }
    const adminOnly = await terminationChangeRefusal(req, previous, updates); // lot C3: decision 1
    if (adminOnly) return res.status(403).json({ error: adminOnly, code: 'ADMIN_ONLY' });
    // Lot A1: an internally-resolved domain (local suffix / Technitium zone) stays DNS_WILDCARD.
    const mode = updates.certMode !== undefined ? await resolveCertMode(previous.name, updates.certMode, previous.certMode) : null;
    // L3: direct issuance guard on the effective mode (an HTTP_PER_HOST or internal domain cannot issue directly).
    const effectiveMode = mode?.certMode ?? previous.certMode;
    const direct = await validateDirectIssuance(updates.acmeCredentialId !== undefined ? updates.acmeCredentialId : previous.acmeCredentialId, { certMode: effectiveMode, isLocal: await isInternalName(previous.name) });
    if (!direct.ok) return res.status(400).json({ error: direct.error });
    // Lot R5: a Dispatcher's custody is deduced from the certificate mode (custodyByMode.ts), before the checks below
    const byMode = custodyByMode({ tlsTermination: updates.tlsTermination ?? previous.tlsTermination, certMode: effectiveMode, requested: updates.dispatcherCustody });
    if (!byMode.ok) return res.status(400).json({ error: byMode.error, code: byMode.code });
    if (byMode.custody) updates.dispatcherCustody = byMode.custody;
    const termination = await validateTermination({ tlsTermination: updates.tlsTermination ?? previous.tlsTermination, dispatcherCustody: updates.dispatcherCustody ?? previous.dispatcherCustody, traefikId: updates.traefikId !== undefined ? updates.traefikId : previous.traefikId, certificateType: updates.certificateType ?? previous.certificateType, certMode: effectiveMode, domainId: id });
    if (!termination.ok) return res.status(400).json({ error: termination.error }); // lot 5
    const custody = custodyDecision({ tlsTermination: updates.tlsTermination ?? previous.tlsTermination, tlsTerminationActive: previous.tlsTerminationActive, requested: updates.dispatcherCustody, stored: previous.dispatcherCustody });
    if (!custody.ok) return res.status(400).json({ error: custody.error }); // Track 1 lot 2: no phantom custody
    const http01Clash = await masterSideConflict({ id, traefikId: updates.traefikId !== undefined ? updates.traefikId : previous.traefikId, certMode: effectiveMode, tlsTermination: updates.tlsTermination ?? previous.tlsTermination });
    if (http01Clash) return res.status(400).json({ error: http01Clash }); // lot C2: the Master side keeps the Dispatchers' HTTP-01 working

    const domain = await prisma.domain.update({
      where: { id },
      data: {
        description: updates.description,
        traefikId: updates.traefikId,
        autoSync: updates.autoSync,
        certificateType: updates.certificateType,
        certMode: mode?.certMode,
        dnsCredentialId: updates.dnsCredentialId,
        acmeCredentialId: updates.acmeCredentialId !== undefined || mode ? direct.acmeCredentialId : undefined,
        syncStatus: updates.syncStatus,
        positionX: updates.positionX,
        positionY: updates.positionY,
        wildcardSans: updates.wildcardSans,
        wwwRedirect: updates.wwwRedirect,
        forceHttps: updates.forceHttps,
        disableLanOnly: updates.disableLanOnly,
        tlsTermination: updates.tlsTermination,
        dispatcherCustody: custody.custody
      } as Prisma.DomainUncheckedUpdateInput,
      include: {
        traefik: { select: { id: true, name: true } }
      }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.DOMAIN,
      resourceType: 'Domain',
      resourceId: domain.id,
      resourceName: domain.name,
      previousState: previous,
      newState: domain,
      userId: req.session?.user?.id
    });

    // Auto-apply config if domain is assigned to a Traefik instance
    if (domain.traefikId) {
      traefikService.autoApplyConfig(domain.traefikId).catch(err => {
        console.error('[Domain Update] Auto-apply failed:', err);
      });
    }
    // Lot C2: a termination change is a handover — started now (the Dispatcher prepared / recreated, then the flip)
    if (updates.tlsTermination !== undefined && updates.tlsTermination !== previous.tlsTermination) {
      setTimeout(() => { import('../../services/traefik/dispatcherTls/handover.js').then((h) => h.advanceHandovers()).catch((e: Error) => console.error('[Domain Update] Handover start failed:', e.message)); }, 2_000).unref?.();
    }
    // Also update old traefik if assignment changed
    if (previous?.traefikId && previous.traefikId !== domain.traefikId) {
      traefikService.autoApplyConfig(previous.traefikId).catch(err => {
        console.error('[Domain Update] Auto-apply old traefik failed:', err);
      });
    }

    res.json({ ...domain, ...(mode?.forced ? { certModeWarning: mode.reason } : {}), ...(termination.warning ? { terminationWarning: termination.warning } : {}), ...(domain.tlsTermination !== domain.tlsTerminationActive ? { terminationHandover: 'pending' } : {}) });
  } catch (error) {
    console.error('Error updating domain:', error);
    res.status(500).json({ error: 'Failed to update domain' });
  }
});

// Update domain position
router.patch('/:id/position', scopedDomain, requirePermission('domains:write'), validateBody(UpdateDomainPositionSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { positionX, positionY } = req.body;

    const domain = await prisma.domain.update({
      where: { id },
      data: { positionX, positionY }
    });

    res.json(domain);
  } catch (error) {
    console.error('Error updating position:', error);
    res.status(500).json({ error: 'Failed to update position' });
  }
});

// Delete domain
router.delete('/:id', scopedDomain, requirePermission('domains:delete'), async (req, res) => {
  try {
    const { id } = req.params;

    const domain = await prisma.domain.findUnique({
      where: { id },
      include: { routes: true, records: true }
    });

    if (!domain) {
      return res.status(404).json({ error: 'Domain not found' });
    }

    const traefikIdToUpdate = domain.traefikId;
    // Scoped delete: the services (and their backends) exclusive to this domain go too; shared ones
    // only lose their route on it (utils/scopeCascade.ts). Unscoped: historical cascade, unchanged.
    const scope = await scopeFor(req);
    const cascade = scope ? await domainCascade(id, scope.grantee) : null;

    // Delete related records, routes, and domain atomically
    await prisma.$transaction([
      prisma.dnsRecord.deleteMany({ where: { domainId: id } }),
      prisma.route.deleteMany({ where: { domainId: id } }),
      prisma.domain.delete({ where: { id } }),
      ...(cascade ? [prisma.service.deleteMany({ where: { id: { in: cascade.serviceIds }, routes: { none: {} } } })] : [])
    ]);
    if (cascade) await purgeDetachedBackends(cascade.backendIds);
    if (domain.wafEnabled && traefikIdToUpdate) logWafOutcome(traefikIdToUpdate, await reconcileDispatcherWaf(traefikIdToUpdate, 'off')); // brique 4: maybe its Dispatcher's last WAF domain

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.DOMAIN,
      resourceType: 'Domain',
      resourceId: id,
      resourceName: domain.name,
      previousState: domain,
      userId: req.session?.user?.id
    });

    // Auto-apply config if domain was assigned to a Traefik instance
    if (traefikIdToUpdate) {
      traefikService.autoApplyConfig(traefikIdToUpdate).catch(err => {
        console.error('[Domain Delete] Auto-apply failed:', err);
      });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting domain:', error);
    res.status(500).json({ error: 'Failed to delete domain' });
  }
});

export default router;
