import { Router } from 'express';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import dnsService from '../services/dnsService.js';
import certificateService from '../services/certificateService.js';
import traefikService from '../services/traefikService.js';

const router = Router();

// Get all domains
router.get('/', async (req, res) => {
  try {
    const { traefikId, provider, status } = req.query;

    const where = {};
    if (traefikId) where.traefikId = traefikId;
    if (provider) where.provider = provider;
    if (status) where.status = status;

    const domains = await prisma.domain.findMany({
      where,
      include: {
        traefik: {
          select: { id: true, name: true, role: true }
        },
        routes: true,
        dynHost: {
          select: { id: true, enabled: true, lastIp: true, lastUpdate: true, provider: true }
        },
        localCertificate: {
          select: { id: true, generatedAt: true, expiresAt: true }
        },
        _count: {
          select: { records: true, routes: true }
        }
      },
      orderBy: { name: 'asc' }
    });

    res.json(domains);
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
        ovhCredential: {
          select: { id: true, name: true, endpoint: true }
        }
      }
    });

    if (!domain) {
      return res.status(404).json({ error: 'Domain not found' });
    }

    res.json(domain);
  } catch (error) {
    console.error('Error fetching domain:', error);
    res.status(500).json({ error: 'Failed to fetch domain' });
  }
});

// Create domain
router.post('/', async (req, res) => {
  try {
    const {
      name,
      description,
      provider,
      traefikId,
      autoSync,
      certificateType,
      ovhCredentialId,
      positionX,
      positionY,
      wildcardSans,
      wwwRedirect
    } = req.body;

    // Validate domain name (allow subdomains and local TLDs)
    const domainRegex = /^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/;
    if (!domainRegex.test(name) || name.length > 253) {
      return res.status(400).json({ error: 'Invalid domain name' });
    }

    const domainName = name.toLowerCase();
    const isLocalDomain = dnsService.isLocalDomain(domainName);

    // For local domains, auto-set provider to LOCAL and certificateType to MKCERT
    const effectiveProvider = isLocalDomain ? 'LOCAL' : (provider || 'MANUAL');
    const effectiveCertType = isLocalDomain ? 'MKCERT' : (certificateType || 'LETSENCRYPT');

    const domain = await prisma.domain.create({
      data: {
        name: domainName,
        description,
        provider: effectiveProvider,
        traefikId,
        autoSync: autoSync || false,
        certificateType: effectiveCertType,
        ovhCredentialId,
        positionX: positionX || 0,
        positionY: positionY || 0,
        wildcardSans: wildcardSans || [],
        wwwRedirect: wwwRedirect || 'NONE'
      },
      include: {
        traefik: { select: { id: true, name: true } }
      }
    });

    // For local domains, automatically set up DNS and generate certificate
    let dnsResult = null;
    let certResult = null;

    if (isLocalDomain) {
      try {
        // Setup DNS zone and records
        dnsResult = await dnsService.setupLocalDomain(domainName);
        console.log(`DNS setup for ${domainName}:`, dnsResult);

        // Generate mkcert certificate (uses domain.id to look up domain and create LocalCertificate)
        certResult = await certificateService.generateCertificate(domain.id);
        console.log(`Certificate generated for ${domainName}:`, certResult);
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
      newState: { ...domain, dnsResult, certResult },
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
      localSetup: isLocalDomain ? { dns: dnsResult, certificate: certResult } : null
    };

    res.status(201).json(response);
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'Domain already exists' });
    }
    console.error('Error creating domain:', error);
    res.status(500).json({ error: 'Failed to create domain' });
  }
});

// Update domain
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const previous = await prisma.domain.findUnique({ where: { id } });

    const domain = await prisma.domain.update({
      where: { id },
      data: {
        description: updates.description,
        provider: updates.provider,
        traefikId: updates.traefikId,
        autoSync: updates.autoSync,
        certificateType: updates.certificateType,
        ovhCredentialId: updates.ovhCredentialId,
        status: updates.status,
        positionX: updates.positionX,
        positionY: updates.positionY,
        wildcardSans: updates.wildcardSans,
        wwwRedirect: updates.wwwRedirect
      },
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

    res.json(domain);
  } catch (error) {
    console.error('Error updating domain:', error);
    res.status(500).json({ error: 'Failed to update domain' });
  }
});

// Update domain position
router.patch('/:id/position', async (req, res) => {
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

// Assign domain to Traefik instance
router.patch('/:id/assign', async (req, res) => {
  try {
    const { id } = req.params;
    const { traefikId } = req.body;

    // Get previous domain to check old traefik assignment
    const previousDomain = await prisma.domain.findUnique({
      where: { id },
      select: { traefikId: true, name: true }
    });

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
            error: `Domain ${previousDomain.name} is already assigned to parent Master. Remove it from Master first.`,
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
            error: `Domain ${previousDomain.name} is already assigned to child dispatcher ${domainOnChild.traefik.name}. Remove it from child first.`,
            code: 'DOMAIN_ON_CHILD'
          });
        }
      }
    }

    const domain = await prisma.domain.update({
      where: { id },
      data: { traefikId },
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

// Delete domain
router.delete('/:id', async (req, res) => {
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

    // Delete related records and routes first
    await prisma.dnsRecord.deleteMany({ where: { domainId: id } });
    await prisma.route.deleteMany({ where: { domainId: id } });
    await prisma.domain.delete({ where: { id } });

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

// ===========================================
// Wildcard SANs Auto-Detection
// ===========================================

/**
 * Extract required wildcard SANs from subdomain
 * Example: api.phd.example.test on domain example.test
 * Returns: ['*.phd.example.test'] (for sub-subdomain)
 */
function extractRequiredWildcards(subdomain, domainName) {
  const wildcards = [];

  if (!subdomain || subdomain === '@') {
    return wildcards;
  }

  // Split subdomain into parts
  const parts = subdomain.split('.');

  // If subdomain has more than 1 part, it's a sub-subdomain
  // e.g., api.phd -> parts = ['api', 'phd']
  // We need *.phd.domainName
  if (parts.length > 1) {
    // Remove the first part (the actual subdomain) and create wildcard for the rest
    const parentSubdomain = parts.slice(1).join('.');
    wildcards.push(`*.${parentSubdomain}.${domainName}`);
  }

  return wildcards;
}

/**
 * Analyze all routes for a domain and return required wildcard SANs
 */
async function analyzeRoutesForWildcards(domainId) {
  const domain = await prisma.domain.findUnique({
    where: { id: domainId },
    include: {
      routes: {
        where: { enabled: true },
        select: { subdomain: true, name: true }
      }
    }
  });

  if (!domain) {
    throw new Error('Domain not found');
  }

  const wildcardMap = new Map(); // wildcard -> routes using it
  const currentWildcards = domain.wildcardSans || [];

  for (const route of domain.routes) {
    const requiredWildcards = extractRequiredWildcards(route.subdomain, domain.name);

    for (const wildcard of requiredWildcards) {
      if (!wildcardMap.has(wildcard)) {
        wildcardMap.set(wildcard, []);
      }
      wildcardMap.get(wildcard).push({
        subdomain: route.subdomain,
        name: route.name,
        fullHost: route.subdomain === '@'
          ? domain.name
          : `${route.subdomain}.${domain.name}`
      });
    }
  }

  // Build result
  const suggestions = [];
  for (const [wildcard, routes] of wildcardMap) {
    suggestions.push({
      wildcard,
      routes,
      isConfigured: currentWildcards.includes(wildcard),
      isMissing: !currentWildcards.includes(wildcard)
    });
  }

  // Also include currently configured wildcards that may not have routes
  for (const configured of currentWildcards) {
    if (!wildcardMap.has(configured)) {
      suggestions.push({
        wildcard: configured,
        routes: [],
        isConfigured: true,
        isMissing: false,
        isUnused: true
      });
    }
  }

  return {
    domainName: domain.name,
    currentWildcards,
    suggestions: suggestions.sort((a, b) => a.wildcard.localeCompare(b.wildcard)),
    missingCount: suggestions.filter(s => s.isMissing).length,
    unusedCount: suggestions.filter(s => s.isUnused).length
  };
}

// Get wildcard SANs analysis for a domain
router.get('/:id/wildcards/analyze', async (req, res) => {
  try {
    const { id } = req.params;
    const analysis = await analyzeRoutesForWildcards(id);
    res.json(analysis);
  } catch (error) {
    console.error('Error analyzing wildcards:', error);
    res.status(500).json({ error: error.message || 'Failed to analyze wildcards' });
  }
});

// Sync wildcard SANs - add missing wildcards based on routes
router.post('/:id/wildcards/sync', async (req, res) => {
  try {
    const { id } = req.params;
    const { removeUnused } = req.body; // Option to remove unused wildcards

    const analysis = await analyzeRoutesForWildcards(id);

    // Get current wildcards
    let newWildcards = [...analysis.currentWildcards];

    // Add missing wildcards
    const added = [];
    for (const suggestion of analysis.suggestions) {
      if (suggestion.isMissing) {
        newWildcards.push(suggestion.wildcard);
        added.push(suggestion.wildcard);
      }
    }

    // Optionally remove unused wildcards
    const removed = [];
    if (removeUnused) {
      const usedWildcards = analysis.suggestions
        .filter(s => !s.isUnused)
        .map(s => s.wildcard);

      for (const wc of newWildcards) {
        if (!usedWildcards.includes(wc) && analysis.suggestions.find(s => s.wildcard === wc && s.isUnused)) {
          removed.push(wc);
        }
      }
      newWildcards = newWildcards.filter(wc => !removed.includes(wc));
    }

    // Update domain
    const updated = await prisma.domain.update({
      where: { id },
      data: { wildcardSans: newWildcards }
    });

    // Auto-apply Traefik config if domain is assigned
    if (updated.traefikId) {
      traefikService.autoApplyConfig(updated.traefikId).catch(err => {
        console.error('[Wildcard Sync] Auto-apply failed:', err);
      });
    }

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.DOMAIN,
      resourceType: 'Domain',
      resourceId: id,
      resourceName: updated.name,
      message: `Wildcard SANs synced: added ${added.length}, removed ${removed.length}`,
      userId: req.session?.user?.id
    });

    res.json({
      success: true,
      wildcardSans: newWildcards,
      added,
      removed,
      totalCount: newWildcards.length
    });
  } catch (error) {
    console.error('Error syncing wildcards:', error);
    res.status(500).json({ error: error.message || 'Failed to sync wildcards' });
  }
});

export default router;
