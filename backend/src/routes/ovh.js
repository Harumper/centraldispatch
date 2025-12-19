import { Router } from 'express';
import prisma from '../config/database.js';
import { encrypt, decrypt } from '../utils/encryption.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import ovhService from '../services/ovhService.js';

const router = Router();

// Get all OVH credentials
router.get('/credentials', async (req, res) => {
  try {
    const credentials = await prisma.ovhCredential.findMany({
      select: {
        id: true,
        name: true,
        endpoint: true,
        isActive: true,
        lastUsedAt: true,
        lastError: true,
        createdAt: true,
        _count: {
          select: { domains: true }
        }
      }
    });
    res.json(credentials);
  } catch (error) {
    console.error('Error fetching credentials:', error);
    res.status(500).json({ error: 'Failed to fetch credentials' });
  }
});

// Get credential by ID (without secrets)
router.get('/credentials/:id', async (req, res) => {
  try {
    const credential = await prisma.ovhCredential.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        name: true,
        endpoint: true,
        isActive: true,
        lastUsedAt: true,
        lastError: true,
        createdAt: true,
        domains: {
          select: { id: true, name: true }
        }
      }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }

    res.json(credential);
  } catch (error) {
    console.error('Error fetching credential:', error);
    res.status(500).json({ error: 'Failed to fetch credential' });
  }
});

// Create OVH credential
router.post('/credentials', async (req, res) => {
  try {
    const { name, appKey, appSecret, consumerKey, endpoint } = req.body;

    if (!name || !appKey || !appSecret || !consumerKey) {
      return res.status(400).json({
        error: 'name, appKey, appSecret, and consumerKey are required'
      });
    }

    const credential = await prisma.ovhCredential.create({
      data: {
        name,
        appKey: encrypt(appKey),
        appSecret: encrypt(appSecret),
        consumerKey: encrypt(consumerKey),
        endpoint: endpoint || 'ovh-eu'
      },
      select: {
        id: true,
        name: true,
        endpoint: true,
        isActive: true,
        createdAt: true
      }
    });

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.OVH,
      resourceType: 'OvhCredential',
      resourceId: credential.id,
      resourceName: credential.name,
      userId: req.session?.user?.id
    });

    res.status(201).json(credential);
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'Credential name already exists' });
    }
    console.error('Error creating credential:', error);
    res.status(500).json({ error: 'Failed to create credential' });
  }
});

// Update OVH credential
router.put('/credentials/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, appKey, appSecret, consumerKey, endpoint, isActive } = req.body;

    const updates = { name, endpoint, isActive };

    // Only update secrets if provided
    if (appKey) updates.appKey = encrypt(appKey);
    if (appSecret) updates.appSecret = encrypt(appSecret);
    if (consumerKey) updates.consumerKey = encrypt(consumerKey);

    const credential = await prisma.ovhCredential.update({
      where: { id },
      data: updates,
      select: {
        id: true,
        name: true,
        endpoint: true,
        isActive: true,
        updatedAt: true
      }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.OVH,
      resourceType: 'OvhCredential',
      resourceId: credential.id,
      resourceName: credential.name,
      userId: req.session?.user?.id
    });

    res.json(credential);
  } catch (error) {
    console.error('Error updating credential:', error);
    res.status(500).json({ error: 'Failed to update credential' });
  }
});

// Delete OVH credential
router.delete('/credentials/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Check if any domains use this credential
    const domainsCount = await prisma.domain.count({
      where: { ovhCredentialId: id }
    });

    if (domainsCount > 0) {
      return res.status(400).json({
        error: `Cannot delete: ${domainsCount} domain(s) use this credential`
      });
    }

    const credential = await prisma.ovhCredential.delete({
      where: { id }
    });

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.OVH,
      resourceType: 'OvhCredential',
      resourceId: id,
      resourceName: credential.name,
      userId: req.session?.user?.id
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting credential:', error);
    res.status(500).json({ error: 'Failed to delete credential' });
  }
});

// Test OVH connection
router.post('/credentials/:id/test', async (req, res) => {
  try {
    const { id } = req.params;

    const credential = await prisma.ovhCredential.findUnique({
      where: { id }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }

    const result = await ovhService.testConnection(credential);

    // Update last used
    await prisma.ovhCredential.update({
      where: { id },
      data: {
        lastUsedAt: new Date(),
        lastError: result.success ? null : result.error
      }
    });

    res.json(result);
  } catch (error) {
    console.error('Error testing connection:', error);
    res.status(500).json({ error: 'Failed to test connection' });
  }
});

// List domains from OVH
router.get('/credentials/:id/domains', async (req, res) => {
  try {
    const { id } = req.params;

    const credential = await prisma.ovhCredential.findUnique({
      where: { id }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }

    const domains = await ovhService.listDomains(credential);

    await prisma.ovhCredential.update({
      where: { id },
      data: { lastUsedAt: new Date() }
    });

    res.json(domains);
  } catch (error) {
    console.error('Error listing domains:', error);
    res.status(500).json({ error: 'Failed to list domains' });
  }
});

// Get DNS records for a domain
router.get('/domains/:domain/records', async (req, res) => {
  try {
    const { domain } = req.params;
    const { credentialId } = req.query;

    if (!credentialId) {
      return res.status(400).json({ error: 'credentialId is required' });
    }

    const credential = await prisma.ovhCredential.findUnique({
      where: { id: credentialId }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }

    const records = await ovhService.getDnsRecords(credential, domain);
    res.json(records);
  } catch (error) {
    console.error('Error fetching DNS records:', error);
    res.status(500).json({ error: 'Failed to fetch DNS records' });
  }
});

// Create DNS record on OVH
router.post('/domains/:domain/records', async (req, res) => {
  try {
    const { domain } = req.params;
    const { credentialId, subdomain, fieldType, target, ttl } = req.body;

    if (!credentialId) {
      return res.status(400).json({ error: 'credentialId is required' });
    }

    const credential = await prisma.ovhCredential.findUnique({
      where: { id: credentialId }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }

    const record = await ovhService.createDnsRecord(credential, domain, {
      subdomain,
      fieldType,
      target,
      ttl
    });

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.DNS,
      resourceType: 'DnsRecord',
      resourceId: record.id?.toString(),
      resourceName: `${subdomain}.${domain}`,
      message: 'Created on OVH',
      userId: req.session?.user?.id
    });

    res.status(201).json(record);
  } catch (error) {
    console.error('Error creating DNS record:', error);
    res.status(500).json({ error: 'Failed to create DNS record' });
  }
});

// Delete DNS record on OVH
router.delete('/domains/:domain/records/:recordId', async (req, res) => {
  try {
    const { domain, recordId } = req.params;
    const { credentialId } = req.query;

    if (!credentialId) {
      return res.status(400).json({ error: 'credentialId is required' });
    }

    const credential = await prisma.ovhCredential.findUnique({
      where: { id: credentialId }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }

    await ovhService.deleteDnsRecord(credential, domain, recordId);

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.DNS,
      resourceType: 'DnsRecord',
      resourceId: recordId,
      message: 'Deleted on OVH',
      userId: req.session?.user?.id
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting DNS record:', error);
    res.status(500).json({ error: 'Failed to delete DNS record' });
  }
});

// Sync domain with OVH
router.post('/sync/:domainId', async (req, res) => {
  try {
    const { domainId } = req.params;

    const domain = await prisma.domain.findUnique({
      where: { id: domainId },
      include: { ovhCredential: true, records: true }
    });

    if (!domain) {
      return res.status(404).json({ error: 'Domain not found' });
    }

    if (!domain.ovhCredential) {
      return res.status(400).json({ error: 'No OVH credential linked to this domain' });
    }

    const result = await ovhService.syncDomain(domain);

    await prisma.domain.update({
      where: { id: domainId },
      data: {
        lastSyncAt: new Date(),
        syncError: result.error || null,
        status: result.success ? 'ACTIVE' : 'ERROR'
      }
    });

    await logAudit({
      action: AuditAction.SYNC,
      category: AuditCategory.DOMAIN,
      resourceType: 'Domain',
      resourceId: domainId,
      resourceName: domain.name,
      message: result.success ? 'Sync successful' : result.error,
      userId: req.session?.user?.id
    });

    res.json(result);
  } catch (error) {
    console.error('Error syncing domain:', error);
    res.status(500).json({ error: 'Failed to sync domain' });
  }
});

export default router;
