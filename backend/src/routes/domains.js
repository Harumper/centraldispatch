import { Router } from 'express';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import dnsService from '../services/dnsService.js';
import certificateService from '../services/certificateService.js';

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
      positionY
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
        positionY: positionY || 0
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
        positionY: updates.positionY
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
      select: { traefikId: true }
    });

    const domain = await prisma.domain.update({
      where: { id },
      data: { traefikId },
      include: {
        traefik: { select: { id: true, name: true } }
      }
    });

    // Mark new Traefik instance as dirty
    if (traefikId) {
      await prisma.traefikInstance.update({
        where: { id: traefikId },
        data: { configDirty: true }
      });
    }

    // Mark old Traefik instance as dirty if it was different
    if (previousDomain?.traefikId && previousDomain.traefikId !== traefikId) {
      await prisma.traefikInstance.update({
        where: { id: previousDomain.traefikId },
        data: { configDirty: true }
      });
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

export default router;
