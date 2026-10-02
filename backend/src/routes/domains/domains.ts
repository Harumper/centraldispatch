// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import dnsService from '../../services/dnsService.js';
import { localZoneNames, withLocalZone } from '../../services/dns/localZoneMarker.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateDomainSchema, UpdateDomainSchema } from '../../schemas/domain.js';
import { resolveCertMode } from '../../services/acme/certMode.js';
import { validateDirectIssuance, isInternalName } from '../../services/acme/directIssuance.js';
import { UpdateDomainPositionSchema } from '../../schemas/misc.js';

const router = Router();

/** Pure local suffixes cannot obtain a publicly trusted certificate: steer to split-DNS. */
export const LOCAL_SUFFIX_WARNING =
  'Local suffixes (.local, .lan, …) cannot obtain a public certificate. Use a real sub-domain you own (e.g. lab.yourdomain.com) resolved internally — see Documentation → Local DNS & Split-DNS.';

// Get all domains
router.get('/', async (req, res) => {
  try {
    const { traefikId, syncStatus } = req.query;

    const where: Prisma.DomainWhereInput = {};
    if (traefikId) where.traefikId = String(traefikId);
    if (syncStatus) where.syncStatus = syncStatus as Prisma.EnumDomainSyncStatusFilter;

    const domains = await prisma.domain.findMany({
      where,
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
    res.json(domains.map(d => withLocalZone(d, zones)));
  } catch (error) {
    console.error('Error fetching domains:', error);
    res.status(500).json({ error: 'Failed to fetch domains' });
  }
});

// Get domain by ID
router.get('/:id', async (req, res) => {
  try {
    const domain = await prisma.domain.findUnique({
      where: { id: req.params.id },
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

    res.json(withLocalZone(domain, await localZoneNames()));
  } catch (error) {
    console.error('Error fetching domain:', error);
    res.status(500).json({ error: 'Failed to fetch domain' });
  }
});

// Create domain
router.post('/', requirePermission('domains:write'), validateBody(CreateDomainSchema), async (req, res) => {
  try {
    const {
      name,
      description,
      traefikId,
      autoSync,
      certificateType,
      certMode,
      dnsCredentialId,
      acmeCredentialId,
      positionX,
      positionY,
      wildcardSans,
      wwwRedirect,
      forceHttps
    } = req.body;

    // Validate domain name (allow subdomains and local TLDs)
    const domainRegex = /^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/;
    if (!domainRegex.test(name) || name.length > 253) {
      return res.status(400).json({ error: 'Invalid domain name' });
    }

    const domainName = name.toLowerCase();
    const isLocalDomain = dnsService.isLocalDomain(domainName);

    // `provider` is derived, never chosen by hand (the field had no functional reader):
    // LOCAL for a pure local suffix (.lan, .local…), MANUAL otherwise. Kept in DB so
    // exports/snapshots still serialise it. A local suffix has no public zone and
    // cannot get a publicly trusted cert — the response carries a warning steering to split-DNS.
    const effectiveProvider = isLocalDomain ? 'LOCAL' : 'MANUAL';
    const effectiveCertType = certificateType || 'LETSENCRYPT';
    // Lot A1: HTTP_PER_HOST only for a public domain (local suffix → DNS_WILDCARD).
    const mode = await resolveCertMode(domainName, certMode);
    // L3: direct issuance only for a public DNS_WILDCARD domain, with an existing active credential.
    const direct = await validateDirectIssuance(acmeCredentialId, { certMode: mode.certMode, isLocal: isLocalDomain });
    if (!direct.ok) return res.status(400).json({ error: direct.error });

    const domain = await prisma.domain.create({
      data: {
        name: domainName,
        description,
        provider: effectiveProvider,
        traefikId,
        autoSync: autoSync || false,
        certificateType: effectiveCertType,
        certMode: mode.certMode,
        dnsCredentialId,
        acmeCredentialId: direct.acmeCredentialId,
        positionX: positionX || 0,
        positionY: positionY || 0,
        wildcardSans: wildcardSans || [],
        wwwRedirect: wwwRedirect || 'NONE',
        forceHttps: forceHttps !== false
      } as Prisma.DomainUncheckedCreateInput,
      include: {
        traefik: { select: { id: true, name: true } }
      }
    });

    // For local-suffix domains, automatically set up the internal DNS zone
    let dnsResult = null;

    if (isLocalDomain) {
      try {
        dnsResult = await dnsService.setupLocalDomain(domainName);
        console.log(`DNS setup for ${domainName}:`, dnsResult);
      } catch (localSetupError) {
        console.error(`Error setting up local domain ${domainName}:`, localSetupError);
        // Don't fail the domain creation, just log the error
      }
    }

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.DOMAIN,
      resourceType: 'Domain',
      resourceId: domain.id,
      resourceName: domain.name,
      newState: { ...domain, dnsResult } as unknown as Prisma.InputJsonValue,
      userId: req.session?.user?.id
    });

    // Auto-apply config if domain is assigned to a Traefik instance
    if (traefikId) {
      traefikService.autoApplyConfig(traefikId).catch(err => {
        console.error('[Domain Create] Auto-apply failed:', err);
      });
    }

    // Return domain with local setup info
    const response = {
      ...domain,
      isLocal: isLocalDomain,
      localSetup: isLocalDomain ? { dns: dnsResult } : null,
      warning: isLocalDomain ? LOCAL_SUFFIX_WARNING : null,
      certModeWarning: mode.forced ? mode.reason : null
    };

    res.status(201).json(response);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return res.status(400).json({ error: 'Domain already exists' });
    }
    console.error('Error creating domain:', error);
    res.status(500).json({ error: 'Failed to create domain' });
  }
});

// Update domain
router.put('/:id', requirePermission('domains:write'), validateBody(UpdateDomainSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const previous = await prisma.domain.findUnique({ where: { id } });
    if (!previous) {
      return res.status(404).json({ error: 'Domain not found' });
    }
    // Lot A1: an internally-resolved domain (local suffix / Technitium zone) stays DNS_WILDCARD.
    const mode = updates.certMode !== undefined ? await resolveCertMode(previous.name, updates.certMode, previous.certMode) : null;
    // L3: direct issuance guard on the effective mode (an HTTP_PER_HOST or internal domain cannot issue directly).
    const effectiveMode = mode?.certMode ?? previous.certMode;
    const direct = await validateDirectIssuance(updates.acmeCredentialId !== undefined ? updates.acmeCredentialId : previous.acmeCredentialId, { certMode: effectiveMode, isLocal: await isInternalName(previous.name) });
    if (!direct.ok) return res.status(400).json({ error: direct.error });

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
        disableLanOnly: updates.disableLanOnly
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
    // Also update old traefik if assignment changed
    if (previous?.traefikId && previous.traefikId !== domain.traefikId) {
      traefikService.autoApplyConfig(previous.traefikId).catch(err => {
        console.error('[Domain Update] Auto-apply old traefik failed:', err);
      });
    }

    res.json(mode?.forced ? { ...domain, certModeWarning: mode.reason } : domain);
  } catch (error) {
    console.error('Error updating domain:', error);
    res.status(500).json({ error: 'Failed to update domain' });
  }
});

// Update domain position
router.patch('/:id/position', requirePermission('domains:write'), validateBody(UpdateDomainPositionSchema), async (req, res) => {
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
router.delete('/:id', requirePermission('domains:delete'), async (req, res) => {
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

    // Delete related records, routes, and domain atomically
    await prisma.$transaction([
      prisma.dnsRecord.deleteMany({ where: { domainId: id } }),
      prisma.route.deleteMany({ where: { domainId: id } }),
      prisma.domain.delete({ where: { id } })
    ]);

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
