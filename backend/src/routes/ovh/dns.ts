// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import ovhService from '../../services/ovhService.js';
import dnsService from '../../services/dnsService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateDnsRecordSchema } from '../../schemas/ovh.js';

const router = Router();

// Get DNS records for a domain
router.get('/domains/:domain/records', async (req, res) => {
  try {
    const { domain } = req.params;
    const credentialId = req.query.credentialId as string | undefined;

    if (!credentialId) {
      return res.status(400).json({ error: 'credentialId is required' });
    }

    const credential = await prisma.dnsCredential.findUnique({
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
router.post('/domains/:domain/records', requirePermission('dns:write'), validateBody(CreateDnsRecordSchema), async (req, res) => {
  try {
    const { domain } = req.params;
    const { credentialId, subdomain, fieldType, target, ttl } = req.body;

    if (!credentialId) {
      return res.status(400).json({ error: 'credentialId is required' });
    }

    const credential = await prisma.dnsCredential.findUnique({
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
      resourceId: record.id?.toString() ?? '',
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
router.delete('/domains/:domain/records/:recordId', requirePermission('dns:delete'), async (req, res) => {
  try {
    const { domain, recordId } = req.params;
    const credentialId = req.query.credentialId as string | undefined;

    if (!credentialId) {
      return res.status(400).json({ error: 'credentialId is required' });
    }

    const credential = await prisma.dnsCredential.findUnique({
      where: { id: credentialId }
    });

    if (!credential) {
      return res.status(404).json({ error: 'Credential not found' });
    }

    await ovhService.deleteDnsRecord(credential, domain, parseInt(recordId, 10));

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
router.post('/sync/:domainId', requirePermission('dns:write'), async (req, res) => {
  try {
    const { domainId } = req.params;

    const domain = await prisma.domain.findUnique({
      where: { id: domainId },
      include: { dnsCredential: true, records: true }
    });

    if (!domain) {
      return res.status(404).json({ error: 'Domain not found' });
    }

    if (!domain.dnsCredential) {
      return res.status(400).json({ error: 'No OVH credential linked to this domain' });
    }

    // Refuse to push public records for domains served locally — pushing
    // would re-create the public DNS leak the local-only setup avoids.
    const localZones = await dnsService.listZones().catch(() => []);
    const hasLocalZone = localZones.some(z => (z.name as string | undefined)?.toLowerCase() === domain.name.toLowerCase());
    if (hasLocalZone) {
      if (domain.syncStatus === 'SYNC_FAILED' || domain.syncError) {
        await prisma.domain.update({
          where: { id: domainId },
          data: { syncStatus: 'OK', syncError: null },
        });
      }
      return res.status(409).json({
        error: 'This domain is resolved by the internal DNS server. ' +
               'Syncing to OVH would expose its records publicly. ' +
               'Remove the local zone first if you really want to sync.',
      });
    }

    const result = await ovhService.syncDomain(domain as unknown as Parameters<typeof ovhService.syncDomain>[0]);

    await prisma.domain.update({
      where: { id: domainId },
      data: {
        lastSyncAt: new Date(),
        syncError: result.error || null,
        syncStatus: result.success ? 'OK' : 'SYNC_FAILED'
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
